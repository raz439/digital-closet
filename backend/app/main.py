from typing import cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic_core import PydanticKnownError
from pydantic_core.core_schema import ErrorType
from starlette.middleware.cors import CORSMiddleware

from app.api.main import api_router
from app.core.config import settings


def custom_generate_unique_id(route: APIRoute) -> str:
    return f"{route.tags[0]}-{route.name}"


app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    generate_unique_id_function=custom_generate_unique_id,
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    errors = []
    for error in exc.errors():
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
            message = PydanticKnownError(
                cast(ErrorType, error["type"]), context
            ).message()
        except KeyError, TypeError:
            message = "Invalid value"
        if error["type"] == "value_error" and error["msg"].startswith(
            "value is not a valid email address:"
        ):
            message = "value is not a valid email address"
        if error["type"] == "none_not_allowed":
            message = "This field may not be null"
        errors.append({"type": error["type"], "loc": error["loc"], "msg": message})
    return JSONResponse(status_code=422, content={"detail": errors})


app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_HOST],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get("/api/health", tags=["health"])
def health() -> dict[str, str]:
    """Liveness check; startup migrations verify database connectivity."""
    return {"status": "ok"}
