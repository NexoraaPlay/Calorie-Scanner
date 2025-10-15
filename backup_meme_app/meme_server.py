from fastapi import FastAPI, HTTPException, Request, Response, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timedelta, timezone
from motor.motor_asyncio import AsyncIOMotorClient
from bson import ObjectId
import os
from dotenv import load_dotenv
import base64
import httpx
from emergentintegrations.llm.chat import LlmChat, UserMessage
from emergentintegrations.llm.openai.image_generation import OpenAIImageGeneration

def ensure_timezone_aware(dt):
    """Ensure datetime is timezone-aware (UTC)"""
    if dt and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt

load_dotenv()

app = FastAPI()

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# MongoDB setup
MONGO_URL = os.getenv("MONGO_URL", "mongodb://localhost:27017")
client = AsyncIOMotorClient(MONGO_URL)
db = client.meme_app

# Collections
memes_collection = db.memes
users_collection = db.users
sessions_collection = db.sessions
templates_collection = db.templates

# Get Emergent LLM Key
EMERGENT_LLM_KEY = os.getenv("EMERGENT_LLM_KEY", "")

# Pydantic models
class GenerateCaptionRequest(BaseModel):
    topic: str
    language: str  # 'tr' or 'en'
    user_identifier: str  # email or device_id
    template_id: Optional[str] = None

class GenerateFullMemeRequest(BaseModel):
    topic: str
    language: str
    user_identifier: str

class SaveMemeRequest(BaseModel):
    user_identifier: str
    caption: str
    image_base64: str
    meme_type: str  # 'template' or 'ai_full'
    language: str
    template_id: Optional[str] = None

# Popular meme templates
MEME_TEMPLATES = [
    {"id": "drake", "name": "Drake Hotline Bling", "image_url": "https://i.imgflip.com/30b1gx.jpg"},
    {"id": "distracted", "name": "Distracted Boyfriend", "image_url": "https://i.imgflip.com/1ur9b0.jpg"},
    {"id": "change_mind", "name": "Change My Mind", "image_url": "https://i.imgflip.com/24y43o.jpg"},
    {"id": "two_buttons", "name": "Two Buttons", "image_url": "https://i.imgflip.com/1g8my4.jpg"},
    {"id": "running_away", "name": "Running Away Balloon", "image_url": "https://i.imgflip.com/261o3j.jpg"},
    {"id": "success_kid", "name": "Success Kid", "image_url": "https://i.imgflip.com/1bhk.jpg"},
    {"id": "uno_reverse", "name": "UNO Draw 25", "image_url": "https://i.imgflip.com/3lmzyx.jpg"},
    {"id": "waiting", "name": "Waiting Skeleton", "image_url": "https://i.imgflip.com/2fm6x.jpg"},
]

@app.on_event("startup")
async def startup_db():
    """Initialize templates in database"""
    existing = await templates_collection.count_documents({})
    if existing == 0:
        await templates_collection.insert_many(MEME_TEMPLATES)

@app.get("/")
async def root():
    return {"message": "AI Meme Generator API", "version": "1.0"}

@app.get("/api/templates")
async def get_templates():
    """Get all meme templates"""
    templates = await templates_collection.find({}, {"_id": 0}).to_list(length=100)
    return {"templates": templates}

@app.post("/api/memes/generate-caption")
async def generate_caption(request: GenerateCaptionRequest):
    """Generate AI caption for meme"""
    try:
        # Check user limits
        user = await users_collection.find_one({"$or": [
            {"email": request.user_identifier},
            {"device_id": request.user_identifier}
        ]})
        
        if not user:
            # Create guest user
            user = {
                "device_id": request.user_identifier,
                "daily_count": 0,
                "is_premium": False,
                "last_reset": datetime.now(timezone.utc)
            }
            await users_collection.insert_one(user)
        
        # Reset daily count if needed
        last_reset = ensure_timezone_aware(user.get("last_reset"))
        if last_reset and datetime.now(timezone.utc) - last_reset > timedelta(days=1):
                await users_collection.update_one(
                    {"_id": user["_id"]},
                    {"$set": {"daily_count": 0, "last_reset": datetime.now(timezone.utc)}}
                )
                user["daily_count"] = 0
        
        # Check limits (5 for free users)
        if not user.get("is_premium", False) and user.get("daily_count", 0) >= 5:
            raise HTTPException(
                status_code=429,
                detail="Günlük limit aşıldı! Premium üyelik ile sınırsız meme oluşturun." if request.language == "tr" 
                else "Daily limit reached! Get Premium for unlimited memes."
            )
        
        # Generate caption
        system_message = (
            "Sen viral meme caption'ları yazan bir AI'sın. Komik, kısa ve çarpıcı meme yazıları oluşturuyorsun. "
            "Maksimum 50 kelime."
        ) if request.language == "tr" else (
            "You are an AI that creates viral meme captions. You write funny, short, and punchy meme text. "
            "Maximum 50 words."
        )
        
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"meme_{request.user_identifier}_{datetime.now(timezone.utc).timestamp()}",
            system_message=system_message
        ).with_model("openai", "gpt-4o-mini")
        
        user_message = UserMessage(
            text=f"Konu: {request.topic}\n\nBu konu hakkında komik bir meme caption'ı yaz." if request.language == "tr"
            else f"Topic: {request.topic}\n\nWrite a funny meme caption about this topic."
        )
        
        caption = await chat.send_message(user_message)
        
        # Update user count
        await users_collection.update_one(
            {"_id": user["_id"]},
            {"$inc": {"daily_count": 1}}
        )
        
        return {
            "success": True,
            "caption": caption.strip(),
            "remaining_memes": 4 - user.get("daily_count", 0) if not user.get("is_premium", False) else -1
        }
    
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Caption generation error: {str(e)}")

@app.post("/api/memes/generate-full")
async def generate_full_meme(request: GenerateFullMemeRequest):
    """Generate full AI meme (image + caption)"""
    try:
        # Check user limits
        user = await users_collection.find_one({"$or": [
            {"email": request.user_identifier},
            {"device_id": request.user_identifier}
        ]})
        
        if not user:
            user = {
                "device_id": request.user_identifier,
                "daily_count": 0,
                "is_premium": False,
                "last_reset": datetime.now(timezone.utc)
            }
            await users_collection.insert_one(user)
        
        # Reset if needed
        last_reset_2 = ensure_timezone_aware(user.get("last_reset"))
        if last_reset_2 and datetime.now(timezone.utc) - last_reset_2 > timedelta(days=1):
            await users_collection.update_one(
                {"_id": user["_id"]},
                {"$set": {"daily_count": 0, "last_reset": datetime.now(timezone.utc)}}
            )
            user["daily_count"] = 0
        
        # Check limits
        if not user.get("is_premium", False) and user.get("daily_count", 0) >= 5:
            raise HTTPException(
                status_code=429,
                detail="Günlük limit aşıldı!" if request.language == "tr" else "Daily limit reached!"
            )
        
        # Generate caption first
        caption_system = (
            "Sen viral meme caption'ları yazan bir AI'sın. Komik, kısa ve internet kültürüne uygun yazılar oluşturuyorsun."
        ) if request.language == "tr" else (
            "You are an AI that creates viral meme captions. You write funny, short text that fits internet culture."
        )
        
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"meme_full_{request.user_identifier}_{datetime.now(timezone.utc).timestamp()}",
            system_message=caption_system
        ).with_model("openai", "gpt-4o-mini")
        
        caption_message = UserMessage(
            text=f"Konu: {request.topic}\n\nBu konu hakkında komik bir meme caption'ı yaz (maksimum 40 kelime)."
            if request.language == "tr" else 
            f"Topic: {request.topic}\n\nWrite a funny meme caption about this (max 40 words)."
        )
        
        caption = await chat.send_message(caption_message)
        
        # Generate image prompt
        image_prompt_chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"meme_img_{request.user_identifier}_{datetime.now(timezone.utc).timestamp()}",
            system_message="You create DALL-E image prompts for meme images. Keep it simple, visual, and funny."
        ).with_model("openai", "gpt-4o-mini")
        
        img_prompt_msg = UserMessage(
            text=f"Create a SHORT DALL-E prompt (max 30 words) for a meme image about: {request.topic}\n"
                 f"Caption will be: {caption.strip()}\n"
                 f"Make it simple, funny, and meme-style visual."
        )
        
        image_prompt = await image_prompt_chat.send_message(img_prompt_msg)
        
        # Generate image
        image_gen = OpenAIImageGeneration(api_key=EMERGENT_LLM_KEY)
        images = await image_gen.generate_images(
            prompt=image_prompt.strip(),
            model="gpt-image-1",
            number_of_images=1
        )
        
        if not images or len(images) == 0:
            raise HTTPException(status_code=500, detail="Image generation failed")
        
        image_base64 = base64.b64encode(images[0]).decode('utf-8')
        
        # Update count
        await users_collection.update_one(
            {"_id": user["_id"]},
            {"$inc": {"daily_count": 1}}
        )
        
        return {
            "success": True,
            "caption": caption.strip(),
            "image_base64": f"data:image/png;base64,{image_base64}",
            "remaining_memes": 4 - user.get("daily_count", 0) if not user.get("is_premium", False) else -1
        }
    
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Meme generation error: {str(e)}")

@app.post("/api/memes/save")
async def save_meme(request: SaveMemeRequest):
    """Save meme to gallery"""
    try:
        meme = {
            "user_identifier": request.user_identifier,
            "caption": request.caption,
            "image_base64": request.image_base64,
            "meme_type": request.meme_type,
            "language": request.language,
            "template_id": request.template_id,
            "created_at": datetime.now(timezone.utc)
        }
        
        result = await memes_collection.insert_one(meme)
        
        return {
            "success": True,
            "meme_id": str(result.inserted_id),
            "message": "Meme kaydedildi!" if request.language == "tr" else "Meme saved!"
        }
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Save error: {str(e)}")

@app.get("/api/memes/list/{user_identifier}")
async def list_memes(user_identifier: str):
    """List user's memes"""
    try:
        memes = await memes_collection.find(
            {"user_identifier": user_identifier}
        ).sort("created_at", -1).to_list(length=100)
        
        meme_list = []
        for meme in memes:
            meme_list.append({
                "id": str(meme["_id"]),
                "caption": meme["caption"],
                "image_base64": meme["image_base64"],
                "meme_type": meme["meme_type"],
                "language": meme["language"],
                "created_at": meme["created_at"].isoformat()
            })
        
        return {"memes": meme_list}
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"List error: {str(e)}")

@app.delete("/api/memes/{meme_id}")
async def delete_meme(meme_id: str):
    """Delete a meme"""
    try:
        result = await memes_collection.delete_one({"_id": ObjectId(meme_id)})
        
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Meme not found")
        
        return {"success": True, "message": "Meme deleted"}
    
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Delete error: {str(e)}")

@app.get("/api/user/stats/{user_identifier}")
async def get_user_stats(user_identifier: str):
    """Get user statistics"""
    try:
        user = await users_collection.find_one({"$or": [
            {"email": user_identifier},
            {"device_id": user_identifier}
        ]})
        
        if not user:
            return {
                "daily_count": 0,
                "is_premium": False,
                "remaining_memes": 5
            }
        
        # Reset if needed
        last_reset_2 = ensure_timezone_aware(user.get("last_reset"))
        if last_reset_2 and datetime.now(timezone.utc) - last_reset_2 > timedelta(days=1):
            await users_collection.update_one(
                {"_id": user["_id"]},
                {"$set": {"daily_count": 0, "last_reset": datetime.now(timezone.utc)}}
            )
            user["daily_count"] = 0
        
        remaining = -1 if user.get("is_premium", False) else 5 - user.get("daily_count", 0)
        
        return {
            "daily_count": user.get("daily_count", 0),
            "is_premium": user.get("is_premium", False),
            "remaining_memes": remaining
        }
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Stats error: {str(e)}")

# ============= GOOGLE AUTH ENDPOINTS =============

@app.post("/api/auth/process-session")
async def process_session(request: Request, response: Response, x_session_id: str = Header(None)):
    """Process Emergent Auth session_id"""
    try:
        if not x_session_id:
            raise HTTPException(status_code=400, detail="Session ID required")
        
        async with httpx.AsyncClient() as client:
            auth_response = await client.get(
                "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": x_session_id}
            )
            
            if auth_response.status_code != 200:
                raise HTTPException(status_code=401, detail="Invalid session")
            
            user_data = auth_response.json()
        
        user = await users_collection.find_one({"email": user_data["email"]})
        
        if not user:
            user = {
                "email": user_data["email"],
                "name": user_data.get("name", ""),
                "picture": user_data.get("picture", ""),
                "google_id": user_data["id"],
                "is_premium": False,
                "daily_count": 0,
                "last_reset": datetime.now(timezone.utc),
                "created_at": datetime.now(timezone.utc)
            }
            result = await users_collection.insert_one(user)
            user["_id"] = result.inserted_id
        
        session = {
            "user_id": str(user["_id"]),
            "email": user["email"],
            "session_token": user_data["session_token"],
            "expires_at": datetime.now(timezone.utc) + timedelta(days=7),
            "created_at": datetime.now(timezone.utc)
        }
        await sessions_collection.insert_one(session)
        
        response.set_cookie(
            key="session_token",
            value=user_data["session_token"],
            httponly=True,
            secure=True,
            samesite="none",
            max_age=7 * 24 * 60 * 60,
            path="/"
        )
        
        return {
            "success": True,
            "user": {
                "id": str(user["_id"]),
                "email": user["email"],
                "name": user.get("name", ""),
                "picture": user.get("picture", ""),
                "is_premium": user.get("is_premium", False)
            }
        }
    
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Session error: {str(e)}")

@app.get("/api/auth/session")
async def get_session(request: Request):
    """Check existing session"""
    try:
        session_token = request.cookies.get("session_token")
        
        if not session_token:
            raise HTTPException(status_code=401, detail="Not authenticated")
        
        session = await sessions_collection.find_one({"session_token": session_token})
        
        if not session or session["expires_at"] < datetime.now(timezone.utc):
            raise HTTPException(status_code=401, detail="Invalid session")
        
        user = await users_collection.find_one({"_id": ObjectId(session["user_id"])})
        
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        return {
            "authenticated": True,
            "user": {
                "id": str(user["_id"]),
                "email": user["email"],
                "name": user.get("name", ""),
                "picture": user.get("picture", ""),
                "is_premium": user.get("is_premium", False)
            }
        }
    
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Session check error: {str(e)}")

@app.post("/api/auth/logout")
async def logout(request: Request, response: Response):
    """Logout user"""
    try:
        session_token = request.cookies.get("session_token")
        
        if session_token:
            await sessions_collection.delete_one({"session_token": session_token})
        
        response.delete_cookie(key="session_token", path="/")
        
        return {"success": True, "message": "Logged out"}
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Logout error: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
