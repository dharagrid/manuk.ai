from fastapi import FastAPI, APIRouter, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timedelta
import httpx
import json
from emergentintegrations.llm.chat import LlmChat, UserMessage
from google.cloud import translate_v2 as translate
import asyncio

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Initialize APIs
EMERGENT_LLM_KEY = os.environ.get('EMERGENT_LLM_KEY')
OPENWEATHER_KEY = os.environ.get('OPENWEATHER_KEY')
GOOGLE_APPLICATION_CREDENTIALS = os.environ.get('GOOGLE_APPLICATION_CREDENTIALS')

# Initialize translation client
translate_client = translate.Client() if GOOGLE_APPLICATION_CREDENTIALS else None

# Create the main app
app = FastAPI(title="Manuk - AI Assistant for Grape Farmers", version="1.0.0")
api_router = APIRouter(prefix="/api")
security = HTTPBearer(auto_error=False)

# Models
class User(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    phone: str
    location: str
    subscription_type: str = "free"  # free or premium
    created_at: datetime = Field(default_factory=datetime.utcnow)
    preferred_language: str = "kn"  # kn for Kannada, en for English

class UserCreate(BaseModel):
    name: str
    phone: str
    location: str
    preferred_language: str = "kn"

class ChatMessage(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    message: str
    response: str
    language: str
    query_type: str  # weather, crop_health, prices, pest_disease, cold_storage, subsidy
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class QueryRequest(BaseModel):
    user_id: str
    message: str
    location: Optional[str] = None

class WeatherRequest(BaseModel):
    location: str
    user_id: str

class MandiPriceRequest(BaseModel):
    location: str
    user_id: str

class TranslationRequest(BaseModel):
    text: str
    target_language: str = "kn"
    source_language: str = "en"

# Mock data for development
MOCK_MANDI_PRICES = {
    "Vijayapura": {
        "grapes": {"price": 45, "unit": "per kg", "trend": "up", "last_updated": "2024-01-15"},
        "pomegranate": {"price": 80, "unit": "per kg", "trend": "stable", "last_updated": "2024-01-15"},
    },
    "Bagalkot": {
        "grapes": {"price": 42, "unit": "per kg", "trend": "stable", "last_updated": "2024-01-15"},
        "pomegranate": {"price": 75, "unit": "per kg", "trend": "down", "last_updated": "2024-01-15"},
    }
}

MOCK_COLD_STORAGE = {
    "Vijayapura": [
        {"name": "Karnataka Cold Storage", "availability": "85%", "rent": "₹12/kg/month", "contact": "+91-9876543210"},
        {"name": "Farmers Cold Chain", "availability": "92%", "rent": "₹10/kg/month", "contact": "+91-9876543211"},
    ],
    "Bagalkot": [
        {"name": "Agri Cool Storage", "availability": "78%", "rent": "₹11/kg/month", "contact": "+91-9876543212"},
    ]
}

# Helper Functions
async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    """Simple authentication - in production, implement proper JWT validation"""
    if not credentials:
        return None
    
    # For demo, we'll assume the token is the user_id
    user = await db.users.find_one({"id": credentials.credentials})
    return User(**user) if user else None

async def translate_to_kannada(text: str) -> str:
    """Translate English text to Kannada"""
    if not translate_client:
        return text  # Return original if translation not available
    
    try:
        result = translate_client.translate(text, target_language='kn', source_language='en')
        return result['translatedText']
    except Exception as e:
        logging.warning(f"Translation failed: {e}")
        return text

async def get_weather_data(location: str) -> Dict[str, Any]:
    """Get weather data from OpenWeather API"""
    if not OPENWEATHER_KEY:
        return {"error": "Weather service not configured"}
    
    try:
        # First, get coordinates for the location
        async with httpx.AsyncClient() as client:
            geo_response = await client.get(
                f"http://api.openweathermap.org/geo/1.0/direct",
                params={
                    "q": f"{location},Karnataka,IN",
                    "limit": 1,
                    "appid": OPENWEATHER_KEY
                }
            )
            
            if not geo_response.json():
                return {"error": "Location not found"}
            
            coords = geo_response.json()[0]
            lat, lon = coords['lat'], coords['lon']
            
            # Get weather data
            weather_response = await client.get(
                f"http://api.openweathermap.org/data/2.5/forecast",
                params={
                    "lat": lat,
                    "lon": lon,
                    "appid": OPENWEATHER_KEY,
                    "units": "metric"
                }
            )
            
            weather_data = weather_response.json()
            
            # Process 7-day forecast
            forecast = []
            for item in weather_data['list'][:35]:  # 5 days * 7 intervals per day
                forecast.append({
                    "date": item['dt_txt'],
                    "temperature": item['main']['temp'],
                    "humidity": item['main']['humidity'],
                    "description": item['weather'][0]['description'],
                    "rain_probability": item.get('rain', {}).get('3h', 0)
                })
            
            return {
                "location": location,
                "current": {
                    "temperature": forecast[0]['temperature'],
                    "humidity": forecast[0]['humidity'],
                    "description": forecast[0]['description']
                },
                "forecast": forecast[:7]  # 7-day forecast
            }
            
    except Exception as e:
        logging.error(f"Weather API error: {e}")
        return {"error": "Weather service temporarily unavailable"}

async def classify_query_type(message: str) -> str:
    """Classify the type of farmer query using AI"""
    if not EMERGENT_LLM_KEY:
        return "general"
    
    try:
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id="query_classifier",
            system_message="""You are a query classifier for agricultural queries. 
            Classify the following query into one of these categories:
            - weather: questions about weather, rain, temperature, climate
            - crop_health: questions about plant health, diseases, NDVI, growth
            - prices: questions about market prices, mandi rates, selling prices
            - pest_disease: questions about pests, diseases, treatment
            - cold_storage: questions about storage facilities, preservation
            - subsidy: questions about government schemes, subsidies, benefits
            - general: general agricultural advice
            
            Respond with only the category name."""
        ).with_model("openai", "gpt-4o-mini")
        
        user_message = UserMessage(text=message)
        response = await chat.send_message(user_message)
        
        return response.strip().lower()
        
    except Exception as e:
        logging.warning(f"Query classification failed: {e}")
        return "general"

async def generate_ai_response(message: str, query_type: str, user_data: dict = None) -> str:
    """Generate AI response for farmer queries"""
    if not EMERGENT_LLM_KEY:
        return "AI service temporarily unavailable. Please try again later."
    
    try:
        system_message = f"""You are Manuk, an AI assistant for grape farmers in Vijayapura, Karnataka. 
        
        Your role:
        - Help farmers improve vineyard productivity and profitability
        - Provide clear, actionable advice (not just data)
        - Use simple, farmer-friendly language
        - Focus on practical solutions
        
        Current query type: {query_type}
        User location: {user_data.get('location', 'Vijayapura') if user_data else 'Vijayapura'}
        
        Always provide:
        1. Direct answer to the question
        2. Actionable advice
        3. Best practices for grape farming
        
        Keep responses concise but helpful."""
        
        chat = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"farmer_chat_{user_data.get('id', 'anonymous') if user_data else 'anonymous'}",
            system_message=system_message
        ).with_model("openai", "gpt-4o-mini")
        
        user_message = UserMessage(text=message)
        response = await chat.send_message(user_message)
        
        return response
        
    except Exception as e:
        logging.error(f"AI response generation failed: {e}")
        return "I'm having trouble processing your request right now. Please try again in a moment."

# API Routes
@api_router.post("/users/register", response_model=User)
async def register_user(user_data: UserCreate):
    """Register a new farmer"""
    user = User(**user_data.dict())
    await db.users.insert_one(user.dict())
    return user

@api_router.get("/users/{user_id}", response_model=User)
async def get_user(user_id: str):
    """Get user information"""
    user = await db.users.find_one({"id": user_id})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return User(**user)

@api_router.post("/chat")
async def chat_with_manuk(request: QueryRequest):
    """Main chat endpoint for farmer queries"""
    try:
        # Get user data
        user = await db.users.find_one({"id": request.user_id})
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        user_data = User(**user)
        
        # Classify query type
        query_type = await classify_query_type(request.message)
        
        # Generate AI response based on query type
        english_response = ""
        
        if query_type == "weather":
            weather_data = await get_weather_data(request.location or user_data.location)
            if "error" not in weather_data:
                weather_summary = f"""Current weather in {weather_data['location']}:
                Temperature: {weather_data['current']['temperature']}°C
                Humidity: {weather_data['current']['humidity']}%
                Conditions: {weather_data['current']['description']}
                
                7-day forecast shows varying conditions. """
                
                enhanced_message = f"{request.message}\n\nCurrent weather data: {weather_summary}"
                english_response = await generate_ai_response(enhanced_message, query_type, user_data.dict())
            else:
                english_response = await generate_ai_response(request.message, query_type, user_data.dict())
        
        elif query_type == "prices":
            location = request.location or user_data.location
            prices = MOCK_MANDI_PRICES.get(location, MOCK_MANDI_PRICES["Vijayapura"])
            price_info = f"""Current mandi prices in {location}:
            Grapes: ₹{prices['grapes']['price']} per kg (trend: {prices['grapes']['trend']})
            Pomegranate: ₹{prices['pomegranate']['price']} per kg (trend: {prices['pomegranate']['trend']})"""
            
            enhanced_message = f"{request.message}\n\nCurrent market prices: {price_info}"
            english_response = await generate_ai_response(enhanced_message, query_type, user_data.dict())
        
        elif query_type == "cold_storage":
            location = request.location or user_data.location
            storage_info = MOCK_COLD_STORAGE.get(location, MOCK_COLD_STORAGE["Vijayapura"])
            storage_summary = f"Cold storage facilities in {location}:\n"
            for facility in storage_info:
                storage_summary += f"- {facility['name']}: {facility['availability']} available, {facility['rent']}\n"
            
            enhanced_message = f"{request.message}\n\nCold storage availability: {storage_summary}"
            english_response = await generate_ai_response(enhanced_message, query_type, user_data.dict())
        
        else:
            english_response = await generate_ai_response(request.message, query_type, user_data.dict())
        
        # Translate to Kannada if user prefers Kannada
        final_response = english_response
        if user_data.preferred_language == "kn":
            final_response = await translate_to_kannada(english_response)
        
        # Save chat message
        chat_message = ChatMessage(
            user_id=request.user_id,
            message=request.message,
            response=final_response,
            language=user_data.preferred_language,
            query_type=query_type
        )
        
        await db.chat_messages.insert_one(chat_message.dict())
        
        return {
            "response": final_response,
            "query_type": query_type,
            "language": user_data.preferred_language,
            "english_response": english_response if user_data.preferred_language == "kn" else None
        }
        
    except Exception as e:
        logging.error(f"Chat error: {e}")
        raise HTTPException(status_code=500, detail="Chat service temporarily unavailable")

@api_router.get("/weather/{location}")
async def get_weather(location: str):
    """Get weather forecast for a location"""
    weather_data = await get_weather_data(location)
    if "error" in weather_data:
        raise HTTPException(status_code=400, detail=weather_data["error"])
    return weather_data

@api_router.get("/prices/{location}")
async def get_mandi_prices(location: str):
    """Get mandi prices for a location"""
    prices = MOCK_MANDI_PRICES.get(location)
    if not prices:
        raise HTTPException(status_code=404, detail="Prices not available for this location")
    return {"location": location, "prices": prices}

@api_router.get("/cold-storage/{location}")
async def get_cold_storage(location: str):
    """Get cold storage information for a location"""
    storage = MOCK_COLD_STORAGE.get(location)
    if not storage:
        raise HTTPException(status_code=404, detail="Cold storage information not available for this location")
    return {"location": location, "facilities": storage}

@api_router.post("/translate")
async def translate_text(request: TranslationRequest):
    """Translate text between languages"""
    if not translate_client:
        raise HTTPException(status_code=503, detail="Translation service not available")
    
    try:
        result = translate_client.translate(
            request.text,
            target_language=request.target_language,
            source_language=request.source_language
        )
        
        return {
            "original_text": request.text,
            "translated_text": result['translatedText'],
            "source_language": request.source_language,
            "target_language": request.target_language
        }
    except Exception as e:
        logging.error(f"Translation error: {e}")
        raise HTTPException(status_code=500, detail="Translation failed")

@api_router.get("/chat/history/{user_id}")
async def get_chat_history(user_id: str, limit: int = 10):
    """Get chat history for a user"""
    messages = await db.chat_messages.find(
        {"user_id": user_id}
    ).sort("timestamp", -1).limit(limit).to_list(limit)
    
    return [ChatMessage(**msg) for msg in messages]

# Health check
@api_router.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "services": {
            "ai_chat": "available" if EMERGENT_LLM_KEY else "unavailable",
            "weather": "available" if OPENWEATHER_KEY else "unavailable",
            "translation": "available" if translate_client else "unavailable",
            "database": "connected"
        },
        "timestamp": datetime.utcnow().isoformat()
    }

# Include router
app.include_router(api_router)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)