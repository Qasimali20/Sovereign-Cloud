"""Money math: whole paisa, tax split, custom-order pricing. These back the 'Orders and money' acceptance
criteria, including the worked example Rs 5,000 = Rs 4,310.34 net + Rs 689.66 tax."""

from app import money


def test_split_tax_worked_example() -> None:
    net, tax = money.split_tax(500_000, 0.16)  # Rs 5,000.00
    assert (net, tax) == (431_034, 68_966)     # Rs 4,310.34 + Rs 689.66
    assert net + tax == 500_000


def test_split_tax_always_reconstitutes_total() -> None:
    for total in (1, 99, 100, 12_345, 999_999):
        net, tax = money.split_tax(total, 0.16)
        assert net + tax == total
        assert 0 <= tax <= total


def test_round_up_to_rupee() -> None:
    assert money.round_up_to_rupee(100) == 100
    assert money.round_up_to_rupee(101) == 200
    assert money.round_up_to_rupee(199) == 200
    assert money.round_up_to_rupee(0) == 0


def test_token_cost_matches_rate() -> None:
    # 2,000,000 tokens at Rs 55/1M (5500 paisa) = Rs 110.00
    assert money.token_cost_paisa(2_000_000, 5_500) == 11_000
    # 500,000 tokens at Rs 8/1M (800 paisa) = Rs 4.00
    assert money.token_cost_paisa(500_000, 800) == 400


def test_custom_line_and_order_total() -> None:
    # 3M input @ Rs 55/1M + 1M output @ Rs 170/1M = Rs 165 + Rs 170 = Rs 335.00
    line = money.custom_line_paisa(3_000_000, 1_000_000, 5_500, 17_000)
    assert line == 33_500
    # a second tiny line to force the whole-rupee round-up
    line2 = money.custom_line_paisa(1_000, 0, 5_500, 0)  # Rs 0.0055 -> 1 paisa
    total = money.custom_order_total_paisa([line, line2])
    assert total == 33_600  # 33_501 rounded up to the whole rupee


def test_format_rupees() -> None:
    assert money.format_rupees(431_034) == "Rs 4,310.34"
    assert money.format_rupees(500_000) == "Rs 5,000.00"
    assert money.format_rupees(5) == "Rs 0.05"
