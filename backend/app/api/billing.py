"""Customer billing surface: activate the account, see the balance and pay instructions, price and place a
top-up order, upload a payment proof, and track orders. Money and the order lifecycle live in app.billing,
app.ledger and app.money; these routes are the thin HTTP layer that authenticates, commits and shapes views.
"""

import time
from typing import Annotated

from fastapi import APIRouter, File, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import app_settings, audit, billing, documents, ids, ledger, money, order_status, storage
from app.api.resources import PlatformDep
from app.deps import DB, CurrentUser, OrgAdmin
from app.models import Order, OrderLine, Organization, Package, PaymentProof, Resource, User

router = APIRouter(tags=["billing"])

USAGE_WINDOW_DAYS = 30  # window used to estimate the daily burn rate and days-of-balance-left


# ------------------------------------------------------------------------------------------------------------
# Request bodies
# ------------------------------------------------------------------------------------------------------------

class Activation(BaseModel):
    account_type: str = Field("business", pattern="^(business|individual)$")
    legal_name: str = Field(min_length=1, max_length=200)
    ntn: str = Field("", max_length=32)
    strn: str = Field("", max_length=32)
    billing_address: str = Field(min_length=1, max_length=400)
    city: str = Field(min_length=1, max_length=120)
    billing_contact_name: str = Field("", max_length=120)
    billing_contact_email: str = Field("", max_length=254)
    billing_contact_phone: str = Field("", max_length=32)
    po_required: bool = False


class CustomLine(BaseModel):
    model_id: str = Field(max_length=64)
    input_tokens: int = Field(ge=0, le=1_000_000_000_000)
    output_tokens: int = Field(ge=0, le=1_000_000_000_000)


class CustomQuote(BaseModel):
    lines: list[CustomLine] = Field(min_length=1, max_length=50)


class PlaceOrder(BaseModel):
    type: str = Field(pattern="^(standard|custom)$")
    payment_method: str = Field(pattern="^(bank_transfer|pay_order)$")
    package_id: str | None = None
    lines: list[CustomLine] | None = None


class ProofUpload(BaseModel):
    method: str = Field(pattern="^(bank_transfer|pay_order)$")
    amount_paisa: int = Field(ge=0)
    reference: str = Field(min_length=1, max_length=120)
    bank: str = Field("", max_length=120)
    files: list[str] = Field(default_factory=list, max_length=10)
    note: str = Field("", max_length=1000)
    payment_date: float | None = None
    wht_amount_paisa: int = Field(0, ge=0)
    wht_certificate_file: str = Field("", max_length=300)


# ------------------------------------------------------------------------------------------------------------
# Views
# ------------------------------------------------------------------------------------------------------------

def _settings(db: Session):
    return app_settings.get_settings_row(db)


def package_view(p: Package) -> dict:
    return {"id": p.id, "name": p.name, "price_paisa": p.price_paisa, "credit_paisa": p.credit_paisa,
            "bonus_credit_paisa": p.bonus_credit_paisa, "validity_days": p.validity_days,
            "price": money.format_rupees_whole(p.price_paisa),
            "credit": money.format_rupees_whole(p.credit_paisa + p.bonus_credit_paisa)}


def line_view(ol: OrderLine) -> dict:
    return {"model_id": ol.model_id, "input_tokens": ol.input_tokens, "output_tokens": ol.output_tokens,
            "input_rate_paisa_per_1m": ol.input_rate_paisa_per_1m,
            "output_rate_paisa_per_1m": ol.output_rate_paisa_per_1m, "line_total_paisa": ol.line_total_paisa}


def proof_view(p: PaymentProof) -> dict:
    return {"id": p.id, "method": p.method, "amount_paisa": p.amount_paisa, "reference": p.reference,
            "bank": p.bank, "files": p.files, "note": p.note, "payment_date": p.payment_date,
            "wht_amount_paisa": p.wht_amount_paisa, "status": p.status, "reason": p.reason,
            "created_at": p.created_at, "decided_at": p.decided_at}


def order_view(db: Session, order: Order, detail: bool = False) -> dict:
    view = {
        "id": order.id, "order_number": order.order_number, "type": order.type, "status": order.status,
        "payment_method": order.payment_method, "total_paisa": order.total_paisa, "net_paisa": order.net_paisa,
        "tax_paisa": order.tax_paisa, "tax_rate": order.tax_rate, "credit_paisa": order.credit_paisa,
        "total": money.format_rupees(order.total_paisa), "expires_at": order.expires_at,
        "proforma_url": order.proforma_url, "receipt_url": order.receipt_url,
        "tax_invoice_url": order.tax_invoice_url, "created_at": order.created_at,
    }
    if detail:
        view["lines"] = [line_view(ol) for ol in db.scalars(
            select(OrderLine).where(OrderLine.order_id == order.id).order_by(OrderLine.id))]
        proof = billing._latest_proof(db, order)
        view["proof"] = proof_view(proof) if proof else None
    return view


def _pay_instructions(settings) -> dict:
    """Bank and pay-order details for the payment page, from admin settings. Empty until an admin fills them;
    the `unconfigured` list lets the console warn."""
    return {
        "bank_account_title": settings.bank_account_title, "bank_name": settings.bank_name,
        "bank_branch": settings.bank_branch, "bank_account_number": settings.bank_account_number,
        "bank_iban": settings.bank_iban, "pay_order_payee": settings.pay_order_payee,
        "office_address": settings.office_address,
        "unconfigured": app_settings.unconfigured(settings),
    }


# ------------------------------------------------------------------------------------------------------------
# Routes
# ------------------------------------------------------------------------------------------------------------

def _owned_order(db: Session, user, order_id: str) -> Order:
    order = db.get(Order, order_id)
    if order is None or order.organization_id != user.organization_id:
        raise HTTPException(404, "Order not found")
    return order


def _is_capped_member(user: User) -> bool:
    """A member (not an org admin/owner) who has been given a spend allocation. Such a user sees only their
    own allocation and usage, never the organisation's balance or orders."""
    return user.role == "member" and user.allocation_paisa is not None


@router.get("/billing/summary")
def summary(user: CurrentUser, db: DB) -> dict:
    org = db.get(Organization, user.organization_id)
    settings = _settings(db)
    if _is_capped_member(user):
        remaining = max(0, user.allocation_paisa - ledger.member_spend_paisa(db, user.id))
        return {
            "customer_id": org.customer_id, "activation_status": org.activation_status,
            "balance_paisa": remaining, "balance": money.format_rupees(remaining),
            "alert_level": ledger.alert_level(remaining, org.low_balance_threshold_paisa),
            "orders_under_review": 0, "trial_expires_at": None,
            "tax_rate": settings.tax_rate, "pay_instructions": _pay_instructions(settings),
            "scope": "member", "allocation_paisa": user.allocation_paisa,
            "allocation": money.format_rupees(user.allocation_paisa),
        }
    balance = ledger.balance_paisa(db, org)
    under_review = db.scalar(select(func.count()).select_from(Order).where(
        Order.organization_id == org.id, Order.status == order_status.UNDER_REVIEW))
    return {
        "customer_id": org.customer_id, "activation_status": org.activation_status,
        "balance_paisa": balance, "balance": money.format_rupees(org.balance_cache_paisa),
        "alert_level": ledger.alert_level(balance, org.low_balance_threshold_paisa),
        "orders_under_review": int(under_review or 0),
        "trial_expires_at": ledger.trial_expiry(db, org),
        "tax_rate": settings.tax_rate, "pay_instructions": _pay_instructions(settings),
        "scope": "organization", "allocation_paisa": None, "allocation": None,
    }


def _usage_view(request: Request, db: Session, org: Organization, member: User | None = None) -> dict:
    """Balance and usage for the customer dashboard: how long the balance lasts at the current burn rate,
    where the spend is going (per model and per API key), and the low-balance alert state. When `member` is
    given, everything is scoped to that member: their allocation remaining as the balance, and only the spend
    on the resources they created."""
    restrict = ledger.member_api_key_ids(db, member.id) if member else None
    if member is not None:
        balance = max(0, member.allocation_paisa - ledger.member_spend_paisa(db, member.id))
        trial_left = 0
    else:
        balance = ledger.balance_paisa(db, org)
        trial_left = ledger.trial_remaining_paisa(db, org)
    since = time.time() - USAGE_WINDOW_DAYS * 86400
    daily = ledger.spend_since_paisa(db, org.id, since, restrict) / USAGE_WINDOW_DAYS
    days_left = round(balance / daily, 1) if daily > 0 and balance > 0 else None
    threshold = org.low_balance_threshold_paisa

    catalog = request.app.state.platform.catalog

    def model_label(model_id: str | None) -> str:
        model = catalog.model(model_id) if model_id else None
        return model.name if model else (model_id or "Unattributed")

    by_model = [{"model_id": mid, "name": model_label(mid), "spend_paisa": spend,
                 "spend": money.format_rupees(spend), "tokens_in": ti, "tokens_out": to}
                for mid, spend, ti, to in ledger.spend_by_model(db, org.id, restrict)]

    key_rows = ledger.spend_by_api_key(db, org.id, restrict)
    names = {r.id: r.name for r in db.scalars(
        select(Resource).where(Resource.id.in_([k for k, *_ in key_rows if k])))} if key_rows else {}
    by_key = [{"api_key_id": kid, "name": names.get(kid, "Removed endpoint" if kid else "Unattributed"),
               "spend_paisa": spend, "spend": money.format_rupees(spend), "tokens_in": ti, "tokens_out": to}
              for kid, spend, ti, to in key_rows]

    return {
        "balance_paisa": balance, "balance": money.format_rupees(balance),
        "trial_remaining_paisa": trial_left, "trial_remaining": money.format_rupees(trial_left),
        "threshold_paisa": threshold, "threshold": money.format_rupees(threshold),
        "alert_level": ledger.alert_level(balance, threshold),
        "daily_burn_paisa": int(daily), "daily_burn": money.format_rupees(int(daily)),
        "days_left": days_left, "window_days": USAGE_WINDOW_DAYS,
        "by_model": by_model, "by_key": by_key,
        "scope": "member" if member else "organization",
    }


@router.get("/billing/usage")
def usage(request: Request, user: CurrentUser, db: DB) -> dict:
    member = user if _is_capped_member(user) else None
    return _usage_view(request, db, db.get(Organization, user.organization_id), member)


class AlertThreshold(BaseModel):
    threshold_paisa: int = Field(ge=0, le=10_000_000_000)


@router.put("/billing/alert-threshold")
def set_alert_threshold(body: AlertThreshold, request: Request, admin: OrgAdmin, db: DB) -> dict:
    org = db.get(Organization, admin.organization_id)
    org.low_balance_threshold_paisa = body.threshold_paisa
    # Re-sync the notified level to the current one, so moving the threshold does not immediately re-alert.
    org.balance_alert_level = ledger.alert_level(ledger.balance_paisa(db, org), body.threshold_paisa)
    audit.record(db, request, admin, "billing.alert_threshold", org.customer_id or org.id,
                 threshold_paisa=body.threshold_paisa)
    db.commit()
    return _usage_view(request, db, org)


@router.post("/billing/activate")
def activate(body: Activation, request: Request, admin: OrgAdmin, db: DB) -> dict:
    """Collect the billing profile and activate the account. A Customer ID is assigned once and the one-time
    free trial is granted (once per company email domain). Idempotent on the Customer ID and the trial."""
    if not admin.email_verified:
        raise HTTPException(403, "Verify your email before activating your account.")
    org = db.get(Organization, admin.organization_id)
    for field in ("account_type", "legal_name", "ntn", "strn", "billing_address", "city",
                  "billing_contact_name", "billing_contact_email", "billing_contact_phone", "po_required"):
        setattr(org, field, getattr(body, field))
    if not org.customer_id:
        org.customer_id = ids.next_customer_id(db)
    org.activation_status = "activated"
    settings = _settings(db)
    ledger.grant_trial(db, org, settings,
                       email_domain=ledger.trial_key(admin.email, org.account_type), phone=admin.phone)
    audit.record(db, request, admin, "account.activated", org.customer_id or org.slug,
                 organization_id=org.id, actor_type="customer", entity="organization", entity_id=org.customer_id)
    db.commit()
    return summary(admin, db)


@router.get("/billing/packages")
def packages(user: CurrentUser, db: DB) -> list[dict]:
    rows = db.scalars(select(Package).where(Package.is_active.is_(True))
                      .order_by(Package.sort_order, Package.price_paisa))
    return [package_view(p) for p in rows]


@router.post("/billing/custom/quote")
def custom_quote(body: CustomQuote, platform: PlatformDep, db: DB) -> dict:
    """Live price a custom package without placing an order, so the console calculator updates as the customer
    types. Prices come from the catalogue; the total is split into net and tax at the current rate."""
    settings = _settings(db)
    lines, subtotal = [], 0
    for line in body.lines:
        model = platform.catalog.model(line.model_id)
        if model is None:
            raise HTTPException(400, f"Unknown model {line.model_id!r}.")
        in_rate, out_rate = round(model.price_per_million.input * 100), round(model.price_per_million.output * 100)
        total = money.custom_line_paisa(line.input_tokens, line.output_tokens, in_rate, out_rate)
        subtotal += total
        lines.append({"model_id": model.id, "input_tokens": line.input_tokens, "output_tokens": line.output_tokens,
                      "input_rate_paisa_per_1m": in_rate, "output_rate_paisa_per_1m": out_rate,
                      "line_total_paisa": total})
    grand_total = money.custom_order_total_paisa([line["line_total_paisa"] for line in lines])
    net, tax = money.split_tax(grand_total, settings.tax_rate)
    minimum = settings.min_custom_order_paisa
    return {"lines": lines, "subtotal_paisa": subtotal, "total_paisa": grand_total, "net_paisa": net,
            "tax_paisa": tax, "total": money.format_rupees(grand_total), "min_custom_order_paisa": minimum,
            "below_minimum": minimum > 0 and grand_total < minimum}


@router.post("/billing/orders", status_code=201)
def place_order(body: PlaceOrder, request: Request, admin: OrgAdmin, db: DB, platform: PlatformDep) -> dict:
    org = db.get(Organization, admin.organization_id)
    lines = [line.model_dump() for line in body.lines] if body.lines else None
    order = billing.place_order(db, platform.catalog, org, admin, _settings(db), order_type=body.type,
                                payment_method=body.payment_method, package_id=body.package_id, lines=lines,
                                request=request)
    db.commit()
    return order_view(db, order, detail=True)


@router.get("/billing/orders")
def list_orders(user: CurrentUser, db: DB) -> list[dict]:
    rows = db.scalars(select(Order).where(Order.organization_id == user.organization_id)
                      .order_by(Order.created_at.desc()))
    return [order_view(db, o) for o in rows]


@router.get("/billing/orders/{order_id}")
def get_order(order_id: str, user: CurrentUser, db: DB) -> dict:
    return order_view(db, _owned_order(db, user, order_id), detail=True)


@router.post("/billing/orders/{order_id}/proof", status_code=201)
def upload_proof(order_id: str, body: ProofUpload, request: Request, admin: OrgAdmin, db: DB) -> dict:
    org = db.get(Organization, admin.organization_id)
    order = _owned_order(db, admin, order_id)
    billing.upload_proof(db, org, admin, order, _settings(db), method=body.method, amount_paisa=body.amount_paisa,
                         reference=body.reference, bank=body.bank, files=body.files, note=body.note,
                         payment_date=body.payment_date, wht_amount_paisa=body.wht_amount_paisa,
                         wht_certificate_file=body.wht_certificate_file, request=request)
    db.commit()
    return order_view(db, order, detail=True)


@router.post("/billing/orders/{order_id}/proof-files", status_code=201)
def upload_proof_files(order_id: str, request: Request, admin: OrgAdmin, db: DB,
                       files: Annotated[list[UploadFile], File()]) -> dict:
    """Store files the customer attaches as proof of payment (bank slip, pay-order scan, WHT certificate) and
    return a key for each. The keys are bound to the order when the proof is submitted with files=[keys]."""
    _owned_order(db, admin, order_id)
    settings = request.app.state.settings
    if len(files) > 10:
        raise HTTPException(400, "Attach at most 10 files.")
    stored = []
    for upload in files:
        content_type = (upload.content_type or "").split(";")[0].strip().lower()
        if not storage.is_allowed(content_type):
            raise HTTPException(415, "Only JPG, PNG and PDF files are accepted.")
        data = upload.file.read()
        if not data:
            raise HTTPException(400, "One of the files is empty.")
        if len(data) > settings.max_upload_bytes:
            raise HTTPException(413, f"Each file must be {settings.max_upload_bytes // (1024 * 1024)} MB or smaller.")
        key = storage.put(settings, data, content_type)
        stored.append({"key": key, "filename": upload.filename or "upload", "content_type": content_type})
    return {"files": stored}


def _proof_file_keys(db: Session, order: Order) -> set[str]:
    """Every object key referenced by the order's payment proofs (attachments and WHT certificates). A file
    is downloadable only if its key is in this set, so one order cannot reach another's uploads."""
    keys: set[str] = set()
    for proof in db.scalars(select(PaymentProof).where(PaymentProof.order_id == order.id)):
        keys.update(proof.files or [])
        if proof.wht_certificate_file:
            keys.add(proof.wht_certificate_file)
    return keys


@router.get("/billing/orders/{order_id}/proof-files/{key}")
def download_proof_file(order_id: str, key: str, request: Request, user: CurrentUser, db: DB) -> Response:
    order = _order_for_document(db, user, order_id)
    if key not in _proof_file_keys(db, order):
        raise HTTPException(404, "File not found")
    try:
        data, content_type = storage.get(request.app.state.settings, key)
    except storage.StorageError as exc:
        raise HTTPException(404, "File not found") from exc
    return Response(content=data, media_type=content_type,
                    headers={"Content-Disposition": f'inline; filename="{key}"'})


@router.post("/billing/orders/{order_id}/cancel")
def cancel_order(order_id: str, request: Request, admin: OrgAdmin, db: DB) -> dict:
    order = _owned_order(db, admin, order_id)
    try:
        billing.cancel_order(db, order, admin, request=request)
    except order_status.InvalidTransition as exc:
        db.commit()  # the refusal is audited
        raise HTTPException(409, str(exc)) from exc
    db.commit()
    return order_view(db, order, detail=True)


# ------------------------------------------------------------------------------------------------------------
# Documents (proforma invoice, payment receipt, tax invoice) as PDF
# ------------------------------------------------------------------------------------------------------------

def _order_for_document(db: Session, user: User, order_id: str) -> Order:
    """An order the caller may see a document for: their own organisation's, or any order if the caller is
    TMC staff (platform operator or payment reviewer)."""
    order = db.get(Order, order_id)
    staff = user.is_platform_admin or user.is_payment_reviewer
    if order is None or (order.organization_id != user.organization_id and not staff):
        raise HTTPException(404, "Order not found")
    return order


def _order_lines(db: Session, order: Order) -> list[OrderLine]:
    return list(db.scalars(select(OrderLine).where(OrderLine.order_id == order.id).order_by(OrderLine.id)))


def _pdf(data: bytes, filename: str) -> Response:
    return Response(content=data, media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{filename}"'})


@router.get("/billing/orders/{order_id}/proforma.pdf")
def proforma_pdf(order_id: str, user: CurrentUser, db: DB) -> Response:
    order = _order_for_document(db, user, order_id)
    org = db.get(Organization, order.organization_id)
    data = documents.render_proforma(order, org, _settings(db), _order_lines(db, order))
    return _pdf(data, f"{order.order_number}-proforma.pdf")


@router.get("/billing/orders/{order_id}/receipt.pdf")
def receipt_pdf(order_id: str, user: CurrentUser, db: DB) -> Response:
    order = _order_for_document(db, user, order_id)
    if order.status != order_status.BALANCE_CREDITED:
        raise HTTPException(409, "The receipt is available once the payment is approved.")
    org = db.get(Organization, order.organization_id)
    data = documents.render_receipt(order, org, _settings(db), billing._latest_proof(db, order))
    return _pdf(data, f"{order.order_number}-receipt.pdf")


@router.get("/billing/orders/{order_id}/tax-invoice.pdf")
def tax_invoice_pdf(order_id: str, user: CurrentUser, db: DB) -> Response:
    order = _order_for_document(db, user, order_id)
    if order.status != order_status.BALANCE_CREDITED:
        raise HTTPException(409, "The tax invoice is available once the payment is approved.")
    org = db.get(Organization, order.organization_id)
    data = documents.render_tax_invoice(order, org, _settings(db), _order_lines(db, order))
    return _pdf(data, f"{order.order_number}-tax-invoice.pdf")
