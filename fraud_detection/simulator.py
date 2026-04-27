"""
simulator.py — Real transaction streamer using the IEEE-CIS Fraud Detection dataset.

Drop train_transaction.csv and train_identity.csv from Kaggle into the same
folder as this file, then run the server normally:  python main.py

Download from:
    https://www.kaggle.com/competitions/ieee-fraud-detection/data
    (click "Join Competition" → agree to rules → download)

Or via Kaggle CLI:
    pip install kaggle
    kaggle competitions download -c ieee-fraud-detection
    unzip ieee-fraud-detection.zip

The dataset has 590k real e-commerce transactions from Vesta Corporation,
labelled with isFraud (0 or 1). We stream them at 0.8 s cadence so the
rest of the system (graph, rules, ML, SSE) is completely unchanged.
"""

import asyncio
import os
import pandas as pd
from datetime import datetime, timezone

from models import Transaction

# ── File paths ───────────────────────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TX_CSV   = os.path.join(BASE_DIR, "train_transaction.csv")
ID_CSV   = os.path.join(BASE_DIR, "train_identity.csv")

# ── Column mapping notes ─────────────────────────────────────────────────
# card1         → hashed card identifier  → mod-50 → ACC_xxx sender
# addr1         → billing zip (numeric)   → mod-50 → MER_xxx receiver
# P_emaildomain → purchaser email domain  → used as "location" proxy
# TransactionAmt→ real USD amount
# ProductCD     → product category (W/H/C/S/R) → transaction_type
# isFraud       → ground-truth label (logged to console only —
#                 NOT passed to the scoring engine so it must detect it blind)

PRODUCT_TYPE_MAP = {
    "W": "transfer",
    "H": "payment",
    "C": "withdrawal",
    "S": "payment",
    "R": "transfer",
}

# Top email domains present in the dataset — used as "location" strings
# so the geo-jump rule fires meaningfully across domain switches
DOMAIN_LOCATIONS = [
    "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com",
    "live.com", "comcast.net", "att.net", "verizon.net", "anonymous.com",
]


def _load_data() -> pd.DataFrame:
    """
    Loads and merges transaction + identity CSVs.
    Falls back gracefully if identity CSV is missing.
    Only reads columns we actually use to keep memory reasonable.
    """
    tx_cols = [
        "TransactionID", "TransactionAmt", "ProductCD",
        "card1", "addr1", "P_emaildomain", "isFraud",
    ]
    print("[simulator] Loading train_transaction.csv …")
    tx = pd.read_csv(TX_CSV, usecols=tx_cols)

    if os.path.exists(ID_CSV):
        print("[simulator] Loading train_identity.csv …")
        id_df = pd.read_csv(ID_CSV, usecols=["TransactionID", "DeviceType", "id_30"])
        tx    = tx.merge(id_df, on="TransactionID", how="left")

    # Fill NaN with safe defaults
    tx["addr1"]         = tx["addr1"].fillna(0).astype(int)
    tx["P_emaildomain"] = tx["P_emaildomain"].fillna("unknown.com")
    tx["card1"]         = tx["card1"].fillna(0).astype(int)
    tx["isFraud"]       = tx["isFraud"].fillna(0).astype(int)

    fraud_count = tx["isFraud"].sum()
    print(f"[simulator] Loaded {len(tx):,} transactions  "
          f"({fraud_count:,} labelled fraud = {fraud_count/len(tx)*100:.1f}%)")
    return tx


def _row_to_transaction(row: pd.Series) -> Transaction:
    """Maps one IEEE-CIS row to your Transaction model."""
    # card1 has ~13,500 unique values — use % 500 to keep the graph large
    # enough to show real clustering patterns without exploding memory.
    # addr1 has ~400 unique zip codes — % 200 gives meaningful merchant spread.
    sender_id   = f"ACC_{int(row['card1']) % 500 + 1:04d}"
    receiver_id = f"MER_{int(row['addr1']) % 200 + 1:03d}"

    # Prevent self-loops
    if receiver_id == sender_id:
        receiver_id = f"MER_{(int(row['addr1']) % 200 + 2) % 200 + 1:03d}"

    domain   = str(row["P_emaildomain"])
    location = domain if domain in DOMAIN_LOCATIONS else "other.com"
    tx_type  = PRODUCT_TYPE_MAP.get(str(row.get("ProductCD", "W")), "payment")

    return Transaction(
        transaction_id   = str(row["TransactionID"]),
        timestamp        = datetime.now(timezone.utc).isoformat(),
        sender_id        = sender_id,
        receiver_id      = receiver_id,
        amount           = round(float(row["TransactionAmt"]), 2),
        location         = location,
        transaction_type = tx_type,
    )


async def transaction_stream():
    """
    Async generator that streams real IEEE-CIS transactions one by one
    at 0.8 s cadence, looping the dataset when it reaches the end.

    The ground-truth isFraud label is printed to the console so you
    can validate the engine — but it is NOT fed into the scoring pipeline.
    """
    if not os.path.exists(TX_CSV):
        raise FileNotFoundError(
            f"\n\n  ✗  train_transaction.csv not found at:\n     {TX_CSV}\n\n"
            "  Download it from:\n"
            "  https://www.kaggle.com/competitions/ieee-fraud-detection/data\n"
            "  and place it in the same folder as main.py\n"
        )

    df = _load_data()

    while True:                          # loop dataset for continuous demo
        for _, row in df.iterrows():
            tx    = _row_to_transaction(row)
            label = int(row.get("isFraud", 0))

            # Print real label to console for validation — engine scores blind
            if label == 1:
                print(f"[REAL FRAUD]  {tx.transaction_id}  "
                      f"${tx.amount:.2f}  {tx.sender_id} → {tx.receiver_id}")

            yield tx
            await asyncio.sleep(0.8)