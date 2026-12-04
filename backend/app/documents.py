"""Order documents as PDF: the proforma invoice (available once an order is placed) and, after approval,
the payment receipt and the tax invoice. Rendered on demand from the order, the organisation's billing
profile and the TMC details in app_settings, so they always show exactly what was copied onto the order.

All prices include 16% sales tax; every document shows the amount before tax and the tax separately, as the
spec requires. Pure fpdf2 with core fonts, so there are no font-file or system dependencies.
"""

from datetime import UTC, datetime

from fpdf import FPDF
from fpdf.enums import XPos, YPos

from app import money
from app.models import AppSettings, Order, OrderLine, Organization, PaymentProof

ISSUER = "TMC Agent Platform"
TAX_LABEL = "Sales tax"


def _date(ts: float | None) -> str:
    return datetime.fromtimestamp(ts, UTC).strftime("%d %b %Y") if ts else "-"


class _Invoice(FPDF):
    def line(self, text: str, *, h: float = 6.0, size: float = 10, bold: bool = False) -> None:
        self.set_font("Helvetica", "B" if bold else "", size)
        self.cell(0, h, text, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    def row(self, left: str, right: str, *, bold: bool = False, h: float = 6.0) -> None:
        self.set_font("Helvetica", "B" if bold else "", 10)
        self.cell(130, h, left)
        self.cell(0, h, right, align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def _header(pdf: _Invoice, title: str, order: Order, org: Organization, settings: AppSettings) -> None:
    pdf.line(ISSUER, size=18, bold=True, h=10)
    if settings.office_address:
        pdf.set_font("Helvetica", "", 9)
        pdf.multi_cell(0, 5, settings.office_address)
    pdf.ln(2)
    pdf.line(title, size=14, bold=True, h=9)

    pdf.row("Order number", order.order_number)
    pdf.row("Date", _date(order.created_at))
    pdf.row("Customer ID", org.customer_id or "-")
    pdf.ln(3)

    pdf.line("Billed to", bold=True)
    for text in (org.legal_name or org.company_name or org.name,
                 f"NTN {org.ntn}" if org.ntn else "",
                 f"STRN {org.strn}" if org.strn else "",
                 org.billing_address, org.city,
                 "PO reference required: yes" if org.po_required else ""):
        if text:
            pdf.line(text)
    pdf.ln(3)


def _lines_table(pdf: _Invoice, order: Order, lines: list[OrderLine]) -> None:
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(130, 7, "Description")
    pdf.cell(0, 7, "Amount (incl. tax)", align="R", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Helvetica", "", 10)
    if order.type == "custom" and lines:
        for ol in lines:
            desc = f"{ol.model_id}  ({ol.input_tokens:,} in / {ol.output_tokens:,} out)"
            pdf.cell(130, 6, desc)
            pdf.cell(0, 6, money.format_rupees(ol.line_total_paisa), align="R",
                     new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    else:
        pdf.cell(130, 6, "Prepaid account credit top-up")
        pdf.cell(0, 6, money.format_rupees(order.total_paisa), align="R",
                 new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(2)
    tax_pct = round(order.tax_rate * 100)
    pdf.row("Amount before tax", money.format_rupees(order.net_paisa))
    pdf.row(f"{TAX_LABEL} ({tax_pct}%)", money.format_rupees(order.tax_paisa))
    pdf.row("Total payable", money.format_rupees(order.total_paisa), bold=True, h=7)
    if order.credit_paisa != order.total_paisa:
        pdf.set_font("Helvetica", "", 9)
        pdf.cell(0, 6, f"Account credit added on payment: {money.format_rupees(order.credit_paisa)}",
                 new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def _note(pdf: _Invoice, text: str) -> None:
    pdf.ln(4)
    pdf.set_font("Helvetica", "", 9)
    pdf.multi_cell(0, 5, text)


def _bytes(pdf: _Invoice) -> bytes:
    return bytes(pdf.output())


def _new(title: str, order: Order, org: Organization, settings: AppSettings) -> _Invoice:
    pdf = _Invoice(format="A4", unit="mm")
    pdf.set_auto_page_break(True, margin=18)
    pdf.add_page()
    _header(pdf, title, order, org, settings)
    return pdf


def render_proforma(order: Order, org: Organization, settings: AppSettings, lines: list[OrderLine]) -> bytes:
    pdf = _new("Proforma invoice", order, org, settings)
    _lines_table(pdf, order, lines)
    pay = [f"Pay {money.format_rupees(order.total_paisa)} by "
           + ("bank transfer" if order.payment_method == "bank_transfer" else "pay order") + "."]
    if order.payment_method == "bank_transfer" and settings.bank_account_number:
        pay.append(f"Account title: {settings.bank_account_title}")
        pay.append(f"Bank: {settings.bank_name}  Branch: {settings.bank_branch}")
        pay.append(f"Account number: {settings.bank_account_number}  IBAN: {settings.bank_iban}")
        pay.append("Enter your order number in the transfer remarks so we can match your payment.")
    elif order.payment_method == "pay_order" and settings.pay_order_payee:
        pay.append(f"Pay order payable to: {settings.pay_order_payee}")
        if settings.office_address:
            pay.append(f"Deliver to: {settings.office_address}")
    pay.append("TMC will never change its bank details by email.")
    _note(pdf, "\n".join(pay))
    _note(pdf, "This is a proforma invoice. No amount is credited until payment is verified.")
    return _bytes(pdf)


def render_receipt(order: Order, org: Organization, settings: AppSettings,
                   proof: PaymentProof | None) -> bytes:
    pdf = _new("Payment receipt", order, org, settings)
    _lines_table(pdf, order, lines=[])
    if proof is not None:
        pdf.ln(2)
        pdf.row("Payment reference", proof.reference)
        pdf.row("Amount received", money.format_rupees(proof.amount_paisa))
        if proof.wht_amount_paisa:
            pdf.row("Withholding tax certified", money.format_rupees(proof.wht_amount_paisa))
        pdf.row("Payment date", _date(proof.payment_date))
    _note(pdf, f"Received with thanks. {money.format_rupees(order.credit_paisa)} has been credited to your "
               "prepaid balance.")
    return _bytes(pdf)


def render_tax_invoice(order: Order, org: Organization, settings: AppSettings,
                       lines: list[OrderLine]) -> bytes:
    pdf = _new("Tax invoice", order, org, settings)
    _lines_table(pdf, order, lines)
    _note(pdf, "Paid. This is a tax invoice issued after payment verification.")
    return _bytes(pdf)
