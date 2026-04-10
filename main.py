"""
Darvas Box Breakout Scanner — Indian Stock Market
===================================================
Scans a list of NSE-listed stocks for Darvas Box breakouts using
daily data from Yahoo Finance and sends alerts via Telegram.
"""

import yfinance as yf
import pandas as pd
import requests
from datetime import datetime

# ──────────────────────────── CONFIG ────────────────────────────

TELEGRAM_TOKEN = "8700829691:AAGyJLgEmx9Ld_QqFlYKtuolyvggevbNvMc"
TELEGRAM_CHAT_ID = "6568399500"

STOCKS = [
    "RELIANCE.NS",
    "TCS.NS",
    "HDFCBANK.NS",
    "INFY.NS",
    "ICICIBANK.NS",
    "HINDUNILVR.NS",
    "SBIN.NS",
    "BHARTIARTL.NS",
    "KOTAKBANK.NS",
    "LT.NS",
]

LOOKBACK_DAYS = 150          # Historical data window
ROLLING_HIGH_PERIOD = 100    # Rolling window to find the ceiling
PULLBACK_DAYS = 3            # Min days price must stay below ceiling

# ──────────────────────────── TELEGRAM ──────────────────────────


def send_telegram_alert(stock: str, breakout_price: float, ceiling: float,
                        prev_close: float) -> bool:
    """Send a formatted breakout alert to Telegram."""
    message = (
        "🚨 *DARVAS BREAKOUT DETECTED* 🚨\n"
        "━━━━━━━━━━━━━━━━━━━━━━\n"
        f"📈  *Stock:*  `{stock}`\n"
        f"💥  *Breakout Price:*  ₹{breakout_price:,.2f}\n"
        f"📊  *Darvas Ceiling:*  ₹{ceiling:,.2f}\n"
        f"📉  *Previous Close:*  ₹{prev_close:,.2f}\n"
        f"🕒  *Scanned At:*  {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n"
        "━━━━━━━━━━━━━━━━━━━━━━\n"
        "⚡ _Price has broken above the Darvas Box ceiling!_"
    )

    url = f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/sendMessage"
    payload = {
        "chat_id": TELEGRAM_CHAT_ID,
        "text": message,
        "parse_mode": "Markdown",
    }

    try:
        resp = requests.post(url, json=payload, timeout=10)
        resp.raise_for_status()
        print(f"   ✅ Telegram alert sent for {stock}")
        return True
    except requests.RequestException as exc:
        print(f"   ❌ Failed to send Telegram alert: {exc}")
        return False


# ──────────────────────────── DARVAS LOGIC ──────────────────────


def detect_darvas_breakout(df: pd.DataFrame) -> dict | None:
    """
    Darvas Box Breakout detection using Pandas.

    Steps
    -----
    1. Compute the rolling 100-day high → this is the *Ceiling*.
    2. Verify a pullback: the stock must have closed strictly below the
       ceiling for at least `PULLBACK_DAYS` consecutive days before today,
       confirming a valid Darvas Box has formed.
    3. Check if the latest close has crossed *strictly above* the ceiling.

    Returns a dict with breakout details or None.
    """
    if df is None or len(df) < ROLLING_HIGH_PERIOD + PULLBACK_DAYS + 1:
        return None

    # 1. Ceiling = rolling 100-day high of the 'High' column
    df = df.copy()
    df["Ceiling"] = df["High"].rolling(window=ROLLING_HIGH_PERIOD).max()
    df.dropna(subset=["Ceiling"], inplace=True)

    if len(df) < PULLBACK_DAYS + 1:
        return None

    # Current (latest) bar
    latest = df.iloc[-1]
    latest_close = float(latest["Close"])

    # The ceiling is based on the rolling high *up to* the previous bar,
    # so the breakout comparison is fair (no look-ahead).
    ceiling_value = float(df.iloc[-2]["Ceiling"])

    # 2. Pullback check — the PULLBACK_DAYS bars before today must all
    #    have closed strictly below the ceiling.
    pullback_window = df.iloc[-(PULLBACK_DAYS + 1):-1]  # exclude today
    pullback_valid = all(
        float(row["Close"]) < float(row["Ceiling"])
        for _, row in pullback_window.iterrows()
    )

    if not pullback_valid:
        return None

    # 3. Breakout trigger — today's close crosses strictly above the ceiling
    if latest_close > ceiling_value:
        return {
            "breakout_price": latest_close,
            "ceiling": ceiling_value,
            "prev_close": float(df.iloc[-2]["Close"]),
        }

    return None


# ──────────────────────────── MAIN ──────────────────────────────


def main() -> None:
    print("=" * 55)
    print("   DARVAS BOX BREAKOUT SCANNER — Indian Market (NSE)")
    print("=" * 55)
    print(f"📅  Date       : {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"📊  Stocks     : {len(STOCKS)}")
    print(f"📏  Lookback   : {LOOKBACK_DAYS} days")
    print(f"📐  Ceiling    : {ROLLING_HIGH_PERIOD}-day rolling high")
    print(f"📉  Pullback   : {PULLBACK_DAYS} days below ceiling")
    print("=" * 55)

    breakouts_found = 0

    for idx, stock in enumerate(STOCKS, start=1):
        print(f"\n[{idx}/{len(STOCKS)}] Scanning {stock} …", end=" ")

        try:
            ticker = yf.Ticker(stock)
            df = ticker.history(period=f"{LOOKBACK_DAYS}d")

            if df.empty:
                print("⚠️  No data returned.")
                continue

            print(f"({len(df)} bars fetched)")

            result = detect_darvas_breakout(df)

            if result:
                breakouts_found += 1
                print(f"   🚨 BREAKOUT! Close ₹{result['breakout_price']:,.2f} "
                      f"> Ceiling ₹{result['ceiling']:,.2f}")
                send_telegram_alert(
                    stock=stock,
                    breakout_price=result["breakout_price"],
                    ceiling=result["ceiling"],
                    prev_close=result["prev_close"],
                )
            else:
                print("   — No breakout detected.")

        except Exception as exc:
            print(f"❌ Error: {exc}")

    # ── Summary ──
    print("\n" + "=" * 55)
    if breakouts_found:
        print(f"🏁  Scan complete. {breakouts_found} breakout(s) detected & alerted.")
    else:
        print("🏁  Scan complete. No breakouts found today.")
    print("=" * 55)


if __name__ == "__main__":
    main()
