"""One error shape for every API error, as described in docs/api-contract.md.

{"error": {"code": "not_found", "message": "Item not found", "fields": {}}}
"""

from collections.abc import Mapping, Sequence
from typing import Any, cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic_core import PydanticKnownError
from pydantic_core.core_schema import ErrorType
from starlette.exceptions import HTTPException as StarletteHTTPException

ERROR_CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "too_large",
    422: "validation_error",
}


class FieldValidationError(Exception):
    """Invalid request fields found after schema validation (422)."""

    def __init__(self, fields: Mapping[str, str]) -> None:
        super().__init__("Invalid fields: " + ", ".join(sorted(fields)))
        self.fields = dict(fields)


def error_response(
    status_code: int,
    message: str,
    fields: Mapping[str, str] | None = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    code = ERROR_CODES.get(status_code, "error")
    return JSONResponse(
        status_code=status_code,
        content={
            "error": {"code": code, "message": message, "fields": dict(fields or {})}
        },
        headers=headers,
    )


def field_key(loc: Sequence[int | str], error_type: str) -> str:
    """Body fields are named by their path ("details.fit"); others keep a prefix
    ("query.sort", "path.item_id")."""
    if loc and loc[0] == "body":
        if len(loc) == 1 or error_type == "json_invalid":
            return "body"
        loc = loc[1:]
    return ".".join(str(part) for part in loc)


def safe_message(error: Mapping[str, Any]) -> str:
    # Inputs and exception contexts can contain credentials, including on
    # missing-field errors. Rebuild messages from safe schema constraints;
    # parser/validator reasons can themselves quote submitted values.
    context = {
        key: value
        if isinstance(value, (int, float, bool)) or key in {"pattern", "expected"}
        else "invalid input"
        for key, value in error.get("ctx", {}).items()
    }
    try:
        message = PydanticKnownError(cast(ErrorType, error["type"]), context).message()
    except KeyError, TypeError:
        message = "Invalid value"
    if error["type"] == "value_error" and error["msg"].startswith(
        "value is not a valid email address:"
    ):
        message = "value is not a valid email address"
    if error["type"] == "none_not_allowed":
        message = "This field may not be null"
    return message


async def request_validation_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    fields: dict[str, str] = {}
    for error in exc.errors():
        fields.setdefault(field_key(error["loc"], error["type"]), safe_message(error))
    return error_response(422, "Some fields are invalid", fields)


async def field_validation_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, FieldValidationError)
    return error_response(422, "Some fields are invalid", exc.fields)


async def http_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    return error_response(exc.status_code, str(exc.detail), headers=exc.headers)


def add_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(RequestValidationError, request_validation_handler)
    app.add_exception_handler(FieldValidationError, field_validation_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
