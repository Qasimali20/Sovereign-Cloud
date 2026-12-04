"""Money, always in whole paisa (Rs 1 = 100 paisa); never floats or decimals in storage.

All catalogue prices, package prices and token rates already include tax. For an invoice the tax is split
back out: net = round(total / (1 + tax_rate)) to the nearest paisa, and tax = total - net. Token rates are
quoted per 1,000,000 tokens, in paisa.
"""

from decimal import ROUND_HALF_UP, Decimal

PAISA_PER_RUPEE = 100
TOKENS_PER_UNIT = 1_000_000


def _round_half_up(numerator: int, denominator: int) -> int:
    """Nearest integer of numerator/denominator, halves rounding up. Integer-only, so exact."""
    return (numerator * 2 + denominator) // (denominator * 2)


def split_tax(total_paisa: int, tax_rate: float) -> tuple[int, int]:
    """A tax-inclusive total split into (net, tax), both paisa, net + tax == total.
    Rs 5,000.00 at 0.16 -> (431034, 68966) i.e. Rs 4,310.34 net + Rs 689.66 tax."""
    rate = Decimal(str(tax_rate))
    net = int((Decimal(total_paisa) / (Decimal(1) + rate)).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    return net, total_paisa - net


def round_up_to_rupee(paisa: int) -> int:
    """Round a paisa amount up to the whole rupee (custom-order totals are whole rupees)."""
    return -(-paisa // PAISA_PER_RUPEE) * PAISA_PER_RUPEE


def token_cost_paisa(tokens: int, rate_paisa_per_1m: int) -> int:
    """Cost of `tokens` at a per-1,000,000-token rate, nearest paisa."""
    return _round_half_up(tokens * rate_paisa_per_1m, TOKENS_PER_UNIT)


def custom_line_paisa(input_tokens: int, output_tokens: int,
                      input_rate_paisa_per_1m: int, output_rate_paisa_per_1m: int) -> int:
    """One custom-package line: input and output tokens at the model's per-1M rates, nearest paisa."""
    return (token_cost_paisa(input_tokens, input_rate_paisa_per_1m)
            + token_cost_paisa(output_tokens, output_rate_paisa_per_1m))


def custom_order_total_paisa(line_totals_paisa: list[int]) -> int:
    """A custom order's total: the lines summed, rounded up to the whole rupee."""
    return round_up_to_rupee(sum(line_totals_paisa))


def format_rupees(paisa: int) -> str:
    """Display helper: 431034 -> 'Rs 4,310.34'. Never used for calculation."""
    sign = "-" if paisa < 0 else ""
    rupees, sub = divmod(abs(paisa), PAISA_PER_RUPEE)
    return f"{sign}Rs {rupees:,}.{sub:02d}"


def format_rupees_whole(paisa: int) -> str:
    """Display helper without the sub-rupee part: 500000 -> 'Rs 5,000'. For round amounts like the standard
    package prices, where the trailing '.00' is just noise. Never used for calculation."""
    sign = "-" if paisa < 0 else ""
    rupees = abs(paisa) // PAISA_PER_RUPEE
    return f"{sign}Rs {rupees:,}"
