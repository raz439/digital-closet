from fastapi import APIRouter

from app.api.routes import (
    admin,
    calendar,
    drafts,
    items,
    login,
    media,
    outfits,
    rejected_looks,
    style_photos,
    suggestions,
    taste_quiz,
    uploads,
    users,
)

api_router = APIRouter()
api_router.include_router(login.router)
api_router.include_router(users.router)
api_router.include_router(items.router)
api_router.include_router(uploads.router)
api_router.include_router(drafts.router)
api_router.include_router(suggestions.router)
api_router.include_router(media.router)
api_router.include_router(outfits.router)
api_router.include_router(rejected_looks.router)
api_router.include_router(calendar.router)
api_router.include_router(taste_quiz.router)
api_router.include_router(style_photos.router)
api_router.include_router(admin.router)
