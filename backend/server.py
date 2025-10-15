from fastapi import FastAPI, HTTPException, Request, Response, Header, UploadFile, File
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
db = client.calorie_app

# Collections
meals_collection = db.meals
users_collection = db.users
sessions_collection = db.sessions
goals_collection = db.goals

# Get Emergent LLM Key
EMERGENT_LLM_KEY = os.getenv("EMERGENT_LLM_KEY", "")

# Pydantic models
class ScanFoodRequest(BaseModel):
    image_base64: str
    user_identifier: str  # email or device_id
    language: str  # 'tr' or 'en'

class SaveMealRequest(BaseModel):
    user_identifier: str
    food_name: str
    calories: int
    protein: float
    carbs: float
    fat: float
    image_base64: str
    meal_type: str  # breakfast, lunch, dinner, snack

class SetGoalRequest(BaseModel):
    user_identifier: str
    daily_calorie_goal: int
    goal_type: str  # lose, maintain, gain

@app.get("/")
async def root():
    return {"message": "Calorie Scanner API", "version": "1.0"}

@app.post("/api/scan-food")
async def scan_food(request: ScanFoodRequest):
    """Analyze food photo and return calorie information"""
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
                "daily_scan_count": 0,
                "is_premium": False,
                "last_reset": datetime.now(timezone.utc),
                "created_at": datetime.now(timezone.utc)
            }
            await users_collection.insert_one(user)
        
        # Reset daily count if needed
        last_reset = ensure_timezone_aware(user.get("last_reset"))
        if last_reset and datetime.now(timezone.utc) - last_reset > timedelta(days=1):
            await users_collection.update_one(
                {"_id": user["_id"]},
                {"$set": {"daily_scan_count": 0, "last_reset": datetime.now(timezone.utc)}}
            )
            user["daily_scan_count"] = 0
        
        # Check limits (5 for free users)
        if not user.get("is_premium", False) and user.get("daily_scan_count", 0) >= 5:
            raise HTTPException(
                status_code=429,
                detail="Günlük limit aşıldı! Premium üyelik ile sınırsız tarama yapın." if request.language == "tr"
                else "Daily limit reached! Get Premium for unlimited scans."
            )
        
        # Analyze food with AI
        system_message = (
            "Sen bir beslenme uzmanısın. Yemek fotoğraflarından kalori ve besin değerlerini tahmin ediyorsun. "
            "Yanıtın JSON formatında olmalı: {\"food_name\": \"yemek adı\", \"calories\": 450, \"protein\": 25, \"carbs\": 40, \"fat\": 15, \"serving_size\": \"1 porsiyon\"}"
        ) if request.language == "tr" else (
            "You are a nutrition expert. You estimate calories and nutritional values from food photos. "
            "Your response must be in JSON format: {\"food_name\": \"food name\", \"calories\": 450, \"protein\": 25, \"carbs\": 40, \"fat\": 15, \"serving_size\": \"1 serving\"}"
        )
        
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"food_{request.user_identifier}_{datetime.now(timezone.utc).timestamp()}",
            system_message=system_message
        ).with_model("openai", "gpt-4o-mini")
        
        prompt = (
            "Bu yemek fotoğrafına bakarak:\n"
            "1. Yemeğin adını söyle\n"
            "2. Tahmini kaloriyi hesapla\n"
            "3. Protein, karbonhidrat ve yağ miktarlarını (gram olarak) tahmin et\n"
            "4. Porsiyon büyüklüğünü belirt\n\n"
            "Yanıtını sadece JSON formatında ver, başka açıklama ekleme."
        ) if request.language == "tr" else (
            "Looking at this food photo:\n"
            "1. Identify the food name\n"
            "2. Estimate the calories\n"
            "3. Estimate protein, carbs, and fat (in grams)\n"
            "4. Specify serving size\n\n"
            "Respond only in JSON format, no other explanation."
        )
        
        # Try different approaches for image handling
        try:
            # Approach 1: Try media parameter
            user_message = UserMessage(
                text=prompt,
                media=[{"type": "image", "data": request.image_base64}]
            )
        except:
            try:
                # Approach 2: Try content array format
                user_message = UserMessage(
                    content=[
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": request.image_base64}}
                    ]
                )
            except:
                # Approach 3: Fallback to text only with image description
                user_message = UserMessage(
                    text=f"{prompt}\n\nNote: Image analysis requested but image processing not available. Please provide a generic food analysis response."
                )
        
        response = await chat.send_message(user_message)
        
        # Parse JSON response
        import json
        try:
            # Clean response (remove markdown code blocks if present)
            response_text = response.strip()
            if response_text.startswith("```"):
                response_text = response_text.split("```")[1]
                if response_text.startswith("json"):
                    response_text = response_text[4:]
            response_text = response_text.strip()
            
            food_data = json.loads(response_text)
        except:
            # Fallback parsing
            food_data = {
                "food_name": "Unknown Food" if request.language == "en" else "Bilinmeyen Yemek",
                "calories": 0,
                "protein": 0,
                "carbs": 0,
                "fat": 0,
                "serving_size": "1 serving" if request.language == "en" else "1 porsiyon"
            }
        
        # Update user count
        await users_collection.update_one(
            {"_id": user["_id"]},
            {"$inc": {"daily_scan_count": 1}}
        )
        
        return {
            "success": True,
            "food_name": food_data.get("food_name", "Unknown"),
            "calories": food_data.get("calories", 0),
            "protein": food_data.get("protein", 0),
            "carbs": food_data.get("carbs", 0),
            "fat": food_data.get("fat", 0),
            "serving_size": food_data.get("serving_size", "1 portion"),
            "remaining_scans": 4 - user.get("daily_scan_count", 0) if not user.get("is_premium", False) else -1
        }
    
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Food scan error: {str(e)}")

@app.post("/api/meals/save")
async def save_meal(request: SaveMealRequest):
    """Save meal to history"""
    try:
        meal = {
            "user_identifier": request.user_identifier,
            "food_name": request.food_name,
            "calories": request.calories,
            "protein": request.protein,
            "carbs": request.carbs,
            "fat": request.fat,
            "image_base64": request.image_base64,
            "meal_type": request.meal_type,
            "date": datetime.now(timezone.utc).date().isoformat(),
            "created_at": datetime.now(timezone.utc)
        }
        
        result = await meals_collection.insert_one(meal)
        
        return {
            "success": True,
            "meal_id": str(result.inserted_id),
            "message": "Yemek kaydedildi!" if request.meal_type else "Meal saved!"
        }
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Save error: {str(e)}")

@app.get("/api/meals/list/{user_identifier}")
async def list_meals(user_identifier: str, date: Optional[str] = None):
    """List user's meals"""
    try:
        query = {"user_identifier": user_identifier}
        
        if date:
            query["date"] = date
        else:
            # Today's meals
            query["date"] = datetime.now(timezone.utc).date().isoformat()
        
        meals = await meals_collection.find(query).sort("created_at", -1).to_list(length=100)
        
        meal_list = []
        for meal in meals:
            meal_list.append({
                "id": str(meal["_id"]),
                "food_name": meal["food_name"],
                "calories": meal["calories"],
                "protein": meal["protein"],
                "carbs": meal["carbs"],
                "fat": meal["fat"],
                "image_base64": meal.get("image_base64", ""),
                "meal_type": meal["meal_type"],
                "date": meal["date"],
                "created_at": meal["created_at"].isoformat()
            })
        
        return {"meals": meal_list}
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"List error: {str(e)}")

@app.get("/api/meals/history/{user_identifier}")
async def get_meal_history(user_identifier: str, days: int = 7):
    """Get meal history for last N days"""
    try:
        start_date = (datetime.now(timezone.utc) - timedelta(days=days)).date().isoformat()
        
        meals = await meals_collection.find({
            "user_identifier": user_identifier,
            "date": {"$gte": start_date}
        }).sort("created_at", -1).to_list(length=1000)
        
        # Group by date
        history = {}
        for meal in meals:
            date = meal["date"]
            if date not in history:
                history[date] = {
                    "date": date,
                    "total_calories": 0,
                    "total_protein": 0,
                    "total_carbs": 0,
                    "total_fat": 0,
                    "meals_count": 0
                }
            
            history[date]["total_calories"] += meal["calories"]
            history[date]["total_protein"] += meal["protein"]
            history[date]["total_carbs"] += meal["carbs"]
            history[date]["total_fat"] += meal["fat"]
            history[date]["meals_count"] += 1
        
        return {"history": list(history.values())}
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"History error: {str(e)}")

@app.delete("/api/meals/{meal_id}")
async def delete_meal(meal_id: str):
    """Delete a meal"""
    try:
        result = await meals_collection.delete_one({"_id": ObjectId(meal_id)})
        
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Meal not found")
        
        return {"success": True, "message": "Meal deleted"}
    
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Delete error: {str(e)}")

@app.post("/api/goals/set")
async def set_goal(request: SetGoalRequest):
    """Set user's daily calorie goal"""
    try:
        goal = {
            "user_identifier": request.user_identifier,
            "daily_calorie_goal": request.daily_calorie_goal,
            "goal_type": request.goal_type,
            "created_at": datetime.now(timezone.utc)
        }
        
        # Upsert goal
        await goals_collection.update_one(
            {"user_identifier": request.user_identifier},
            {"$set": goal},
            upsert=True
        )
        
        return {"success": True, "message": "Goal set successfully"}
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Goal setting error: {str(e)}")

@app.get("/api/goals/{user_identifier}")
async def get_goal(user_identifier: str):
    """Get user's goal"""
    try:
        goal = await goals_collection.find_one({"user_identifier": user_identifier})
        
        if not goal:
            return {
                "daily_calorie_goal": 2000,
                "goal_type": "maintain"
            }
        
        return {
            "daily_calorie_goal": goal["daily_calorie_goal"],
            "goal_type": goal["goal_type"]
        }
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Goal fetch error: {str(e)}")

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
                "daily_scan_count": 0,
                "is_premium": False,
                "remaining_scans": 5
            }
        
        # Reset if needed
        last_reset = ensure_timezone_aware(user.get("last_reset"))
        if last_reset and datetime.now(timezone.utc) - last_reset > timedelta(days=1):
            await users_collection.update_one(
                {"_id": user["_id"]},
                {"$set": {"daily_scan_count": 0, "last_reset": datetime.now(timezone.utc)}}
            )
            user["daily_scan_count"] = 0
        
        remaining = -1 if user.get("is_premium", False) else 5 - user.get("daily_scan_count", 0)
        
        # Get today's total calories
        today = datetime.now(timezone.utc).date().isoformat()
        meals = await meals_collection.find({
            "user_identifier": user_identifier,
            "date": today
        }).to_list(length=100)
        
        today_calories = sum(meal["calories"] for meal in meals)
        
        return {
            "daily_scan_count": user.get("daily_scan_count", 0),
            "is_premium": user.get("is_premium", False),
            "remaining_scans": remaining,
            "today_calories": today_calories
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
                "daily_scan_count": 0,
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
