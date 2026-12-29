
// ==========================================
// INSTRUMENT SPECIFICATIONS
// ==========================================

const make = (label, contract, tick, unit, quote = "USD") => ({
    label,
    contract,
    tick,
    unit,
    quote,
    min: 0.01,
    step: 0.01,
    max: 100
});

const PRESETS = {

    // Metals
    XAUUSD: make("Gold", 100, 0.01, 0.10),
    XAGUSD: make("Silver", 5000, 0.001, 0.01),

    // Forex majors
    EURUSD: make("Euro / US dollar", 100000, 0.00001, 0.0001),
    GBPUSD: make("British pound / US dollar", 100000, 0.00001, 0.0001),
    AUDUSD: make("Australian dollar / US dollar", 100000, 0.00001, 0.0001),
    NZDUSD: make("New Zealand dollar / US dollar", 100000, 0.00001, 0.0001),

    USDJPY: make("US dollar / Japanese yen", 100000, 0.001, 0.01, "JPY"),
    USDCAD: make("US dollar / Canadian dollar", 100000, 0.00001, 0.0001, "CAD"),
    USDCHF: make("US dollar / Swiss franc", 100000, 0.00001, 0.0001, "CHF"),

    // Forex crosses
    EURJPY: make("Euro / Japanese yen", 100000, 0.001, 0.01, "JPY"),
    GBPJPY: make("British pound / Japanese yen", 100000, 0.001, 0.01, "JPY"),
    AUDJPY: make("Australian dollar / yen", 100000, 0.001, 0.01, "JPY"),

    EURGBP: make("Euro / British pound", 100000, 0.00001, 0.0001, "GBP"),
    EURAUD: make("Euro / Australian dollar", 100000, 0.00001, 0.0001, "AUD"),
    GBPCAD: make("British pound / Canadian dollar", 100000, 0.00001, 0.0001, "CAD"),

    // Cryptocurrency
    BTCUSD: make("Bitcoin", 1, 0.01, 1),
    ETHUSD: make("Ethereum", 1, 0.01, 1),

    // Indices
    NAS100: make("Nasdaq 100", 1, 0.1, 1),
    US30: make("Dow Jones", 1, 0.1, 1),
    SPX500: make("S&P 500", 1, 0.1, 1)
};


// ==========================================
// NUMBER VALIDATION
// ==========================================

function num(v, label, zero = false) {

    if (
        v === null ||
        v === undefined ||
        String(v).trim() === ""
    ) {
        throw Error("Enter " + label + ".");
    }

    const x = Number(v);

    if (
        !Number.isFinite(x) ||
        (zero ? x < 0 : x <= 0)
    ) {
        throw Error(
            label + " must be " +
            (zero ? "non-negative" : "greater than zero") +
            "."
        );
    }

    return x;
}


// ==========================================
// UNIVERSAL LOT SIZE CALCULATOR
// ==========================================

function estimate({
    symbol,
    entry,
    stop,
    risk,
    crossRate = "",
    brokerSpecs = {}
}) {

    symbol = String(symbol).trim().toUpperCase();

    if (!Object.hasOwn(PRESETS, symbol)) {
        throw Error("Select a supported instrument.");
    }

    // Allow optional broker-specific overrides.
    const p = {
        ...PRESETS[symbol],
        ...brokerSpecs
    };

    entry = num(entry, "Entry price");
    stop = num(stop, "Stop-loss price");
    risk = num(risk, "Risk amount");

    const contract = num(p.contract, "Contract size");
    const tick = num(p.tick, "Tick size");
    const unit = num(p.unit, "Pip / point size");

    const min = num(p.min, "Minimum lot");
    const step = num(p.step, "Lot increment");
    const max = num(p.max, "Maximum lot");

    if (min > max) {
        throw Error(
            "Maximum lot cannot be smaller than minimum lot."
        );
    }

    if (entry === stop) {
        throw Error(
            "Entry and stop-loss must be different."
        );
    }

    const direction = entry > stop ? "BUY" : "SELL";

    const warnings = [];

    // ======================================
    // PRICE PRECISION
    // ======================================

    // Tick alignment is a warning only.
    // It will not block the lot calculation.

    const aligned = price =>
        Math.abs(
            price / tick - Math.round(price / tick)
        ) < 1e-6;

    if (!aligned(entry) || !aligned(stop)) {
        warnings.push(
            "Price does not align with preset tick size " +
            tick +
            ". Actual price distance used. Verify MT5 specifications."
        );
    }

    // ======================================
    // CURRENCY CONVERSION
    // ======================================

    let conversion;
    let conversionNote = "";

    if (p.quote === "USD") {

        conversion = 1;

    } else if (
        crossRate !== null &&
        crossRate !== undefined &&
        String(crossRate).trim() !== ""
    ) {

        // Use manually supplied conversion when available.
        conversion = num(
            crossRate,
            "USD value of 1 " + p.quote
        );

        conversionNote =
            "Using supplied currency conversion rate.";

    } else if (symbol.startsWith("USD")) {

        conversion = 1 / stop;

        conversionNote =
            "USD conversion estimated at the stop price.";

    } else {

        throw Error(
            "Enter the USD value of 1 " +
            p.quote +
            " to calculate this currency pair."
        );
    }

    // ======================================
    // PRICE DISTANCE
    // ======================================

    // IMPORTANT:
    // Use actual price difference.
    // Do not round prices to preset tick size.

    const distance = Math.abs(entry - stop);

    const ticks = distance / tick;

    const pips = distance / unit;

    // Value of one tick for one lot.
    const value = contract * tick * conversion;

    // Value of one pip/point for one lot.
    const pipValue = contract * unit * conversion;

    // Estimated loss for one full lot.
    const perLot = distance * contract * conversion;

    if (!Number.isFinite(perLot) || perLot <= 0) {
        throw Error("Invalid estimated one-lot risk.");
    }

    // ======================================
    // RAW LOT SIZE
    // ======================================

    const raw = risk / perLot;

    let lot = 0;

    // ======================================
    // BROKER LOT ROUNDING
    // ======================================

    if (raw >= min - 1e-10) {

        let k = Math.floor(
            (Math.min(max, raw) - min) / step + 1e-9
        );

        if (k >= 0) {

            lot = Number(
                (min + k * step).toFixed(12)
            );
        }

        // Prevent exceeding estimated risk or maximum lot.
        while (
            lot > 0 &&
            (
                lot * perLot > risk + 1e-9 ||
                lot > max + 1e-10
            )
        ) {

            k--;

            lot = k < 0
                ? 0
                : Number(
                    (min + k * step).toFixed(12)
                );
        }
    }

    // ======================================
    // MINIMUM LOT AND RISK WARNINGS
    // ======================================

    const minimumRisk = min * perLot;

    if (lot === 0) {

        warnings.push(
            "Risk amount is too small for the minimum lot. " +
            "Minimum lot: " + min +
            ". Required estimated risk: $" +
            minimumRisk.toFixed(2)
        );
    }

    if (raw > max) {

        warnings.push(
            "Lot size limited to maximum allowed volume: " +
            max
        );
    }

    // ======================================
    // FINAL ESTIMATED LOSS
    // ======================================

    const loss = lot * perLot;

    conversionNote = [
        conversionNote,
        ...warnings
    ].filter(Boolean).join(" ");

    // ======================================
    // RETURN CALCULATION
    // ======================================

    return {
        direction,
        distance,
        ticks,
        pips,
        unit,

        lot,
        rawLot: raw,

        step,
        min,
        max,

        loss,

        pipValue,
        tickValue: value,

        positionPipValue: lot * pipValue,

        perLot,
        minimumRisk,

        risk,
        entry,
        stop,
        symbol,

        conversionNote,
        warnings,

        contract,
        tick,

        quote: p.quote,
        conversion
    };
}


// ==========================================
// CLOSE TRADE - PROFIT / LOSS
// ==========================================

export function closeEstimate(trade, exit) {

    exit = num(exit, "Exit price");

    const entry = num(
        trade.entry,
        "Entry price"
    );

    const lot = num(
        trade.lot,
        "Lot size",
        true
    );

    const contract = num(
        trade.contract_size,
        "Contract size"
    );

    if (!["BUY", "SELL"].includes(trade.direction)) {
        throw Error("Invalid trade direction.");
    }

    const rate =
        trade.quote_currency === "USD"
            ? 1
            : trade.symbol.startsWith("USD")
                ? 1 / exit
                : num(
                    trade.quote_rate,
                    "USD conversion rate"
                );

    const pnl =
        (exit - entry) *
        (trade.direction === "BUY" ? 1 : -1) *
        lot *
        contract *
        rate;

    if (!Number.isFinite(pnl)) {
        throw Error("Invalid trade calculation.");
    }

    return cents(pnl);
}


// ==========================================
// CURRENCY ROUNDING
// ==========================================

export const cents = x =>
    Math.round(
        (Number(x) + Number.EPSILON) * 100
    ) / 100;


// ==========================================
// DATE AND TIMEZONE
// ==========================================

export function dayKey(value, offset = 0) {

    return new Date(
        new Date(value).getTime() +
        Number(offset) * 60000
    ).toISOString().slice(0, 10);
}


// ==========================================
// ACCOUNT LOSS LIMITS
// ==========================================

export function limitAmount(balance, value, mode) {

    return cents(
        mode === "percent"
            ? Number(balance) * Number(value) / 100
            : Number(value)
    );
}


// ==========================================
// ACCOUNT STATISTICS
// ==========================================

export function accountStats(
    account,
    trades,
    now = new Date()
) {

    const start = Number(account.starting_balance);

    const today = dayKey(
        now,
        account.reset_offset
    );

    let pnl = 0;
    let daily = 0;
    let openRisk = 0;

    let wins = 0;
    let losses = 0;
    let closed = 0;
    let open = 0;

    for (const t of trades) {

        if (t.status === "open") {

            open++;

            openRisk += Number(t.planned_loss);

            continue;
        }

        const n = Number(t.realized_pnl);

        pnl += n;

        closed++;

        if (n > 0) wins++;

        if (n < 0) losses++;

        if (
            dayKey(
                t.closed_at,
                account.reset_offset
            ) === today
        ) {

            daily += n;
        }
    }

    pnl = cents(pnl);

    daily = cents(daily);

    const max = limitAmount(
        start,
        account.max_loss_value,
        account.max_loss_mode
    );

    const day = limitAmount(
        start,
        account.daily_loss_value,
        account.daily_loss_mode
    );

    // Static initial-balance limits.
    // Realized P&L only.
    // Floating equity is not included.

    const maxRemaining = cents(max + pnl);

    const dailyRemaining = cents(day + daily);

    return {

        balance: cents(start + pnl),

        pnl,

        percent: pnl / start * 100,

        daily,

        dailyPercent: daily / start * 100,

        max,

        dailyLimit: day,

        maxRemaining,

        dailyRemaining,

        openRisk: cents(openRisk),

        wins,

        losses,

        closed,

        open,

        winRate: closed
            ? wins / closed * 100
            : 0,

        today,

        maxBreach: maxRemaining <= 0,

        dailyBreach: dailyRemaining <= 0
    };
}


// ==========================================
// EXPORT CALCULATOR FUNCTIONS
// ==========================================

export {
    PRESETS,
    estimate,
    num
};


// ==========================================
// ACCOUNT LIFECYCLE
// ==========================================

export function canTrade(account) {

    return account?.status === "active";
}


export function preferredAccount(
    accounts,
    previous
) {

    return (
        accounts.find(a => a.id === previous)?.id ??
        accounts.find(canTrade)?.id ??
        accounts[0]?.id ??
        null
    );
}


export function lifecycleCounts(accounts) {

    return {

        total: accounts.length,

        active: accounts.filter(canTrade).length,

        breached: accounts.filter(
            a => a.status === "breached"
        ).length
    };
}
