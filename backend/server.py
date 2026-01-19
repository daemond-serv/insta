from fastapi import FastAPI, APIRouter, HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import bcrypt
import jwt
import httpx
import re
import asyncio
from emergentintegrations.llm.chat import LlmChat, UserMessage

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Environment variables
JWT_SECRET = os.environ.get('JWT_SECRET', 'fallback-secret')
GEMINI_API_KEY = os.environ.get('GEMINI_API_KEY')

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Security
security = HTTPBearer()

# Models
class UserRegister(BaseModel):
    email: EmailStr
    password: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class TokenResponse(BaseModel):
    token: str
    email: str

class AnalyzeRequest(BaseModel):
    url: str

class AnalysisResult(BaseModel):
    summary: str
    tags: List[str]
    category: str
    confidence: str

class SavedLink(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    original_url: str
    summary: str
    tags: List[str]
    category: str
    confidence: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class SaveLinkRequest(BaseModel):
    url: str
    summary: str
    tags: List[str]
    category: str
    confidence: str

class SavedLinkResponse(BaseModel):
    id: str
    original_url: str
    summary: str
    tags: List[str]
    category: str
    confidence: str
    created_at: str

# Helper functions
def validate_email_domain(email: str) -> bool:
    """Validate that email is from allowed domains"""
    allowed_domains = ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com']
    domain = email.split('@')[-1].lower()
    return domain in allowed_domains

def hash_password(password: str) -> str:
    """Hash password using bcrypt"""
    return bcrypt.hashpw(password.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')

def verify_password(password: str, hashed: str) -> bool:
    """Verify password against hash"""
    return bcrypt.checkpw(password.encode('utf-8'), hashed.encode('utf-8'))

def create_jwt_token(user_id: str, email: str) -> str:
    """Create JWT token"""
    payload = {
        'user_id': user_id,
        'email': email,
        'exp': datetime.now(timezone.utc) + timedelta(days=30)
    }
    return jwt.encode(payload, JWT_SECRET, algorithm='HS256')

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    """Verify JWT token and return user"""
    try:
        token = credentials.credentials
        payload = jwt.decode(token, JWT_SECRET, algorithms=['HS256'])
        user_id = payload.get('user_id')
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
        return user_id
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")

async def extract_instagram_metadata(url: str) -> dict:
    """Extract metadata from Instagram post URL"""
    try:
        # Extract shortcode from URL
        match = re.search(r'/(p|reel)/([A-Za-z0-9_-]+)', url)
        if not match:
            raise ValueError("Invalid Instagram URL format")
        
        shortcode = match.group(2)
        
        # Try to fetch post data from Instagram's web interface
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        }
        
        async with httpx.AsyncClient() as client:
            # Try embedded endpoint first
            embed_url = f"https://www.instagram.com/p/{shortcode}/embed/captioned/"
            response = await client.get(embed_url, headers=headers, follow_redirects=True, timeout=10)
            
            if response.status_code == 200:
                html = response.text
                
                # Extract caption from HTML
                caption_match = re.search(r'<div class="Caption">\s*(.+?)\s*</div>', html, re.DOTALL)
                caption = caption_match.group(1) if caption_match else ""
                
                # Clean HTML tags from caption
                caption = re.sub(r'<[^>]+>', '', caption).strip()
                
                # Extract hashtags
                hashtags = re.findall(r'#(\w+)', caption)
                
                # Extract username (from URL context)
                username_match = re.search(r'instagram\.com/([^/]+)/', url)
                username = username_match.group(1) if username_match else "unknown"
                
                return {
                    'caption': caption[:500] if caption else "No caption available",
                    'hashtags': hashtags[:10] if hashtags else [],
                    'username': username
                }
            else:
                # Fallback: return minimal data
                return {
                    'caption': "Caption unavailable - post may be private or deleted",
                    'hashtags': [],
                    'username': "unknown"
                }
                
    except Exception as e:
        logging.error(f"Error extracting Instagram metadata: {str(e)}")
        return {
            'caption': "Unable to extract post data",
            'hashtags': [],
            'username': "unknown"
        }

async def analyze_with_gemini(metadata: dict) -> AnalysisResult:
    """Analyze Instagram metadata using Gemini AI"""
    try:
        # Prepare metadata text
        caption = metadata.get('caption', '')
        hashtags = metadata.get('hashtags', [])
        username = metadata.get('username', '')
        
        metadata_text = f"""Instagram Post Metadata:
Username: {username}
Caption: {caption}
Hashtags: {', '.join(['#' + tag for tag in hashtags])}"""
        
        # Create AI prompt
        system_message = """You are an assistant helping users archive social media content.

Analyze ONLY the provided text metadata.
Do NOT assume or infer video or audio content.

Generate:
- a concise summary (max 2 sentences)
- 5-10 searchable tags (lowercase, single words or short phrases)
- one main category
- a confidence level (high, medium, low) based on metadata completeness

If information is limited, stay generic.
Output ONLY valid JSON in this exact format:
{
  "summary": "string",
  "tags": ["string"],
  "category": "string",
  "confidence": "high|medium|low"
}"""
        
        # Initialize Gemini chat
        chat = LlmChat(
            api_key=GEMINI_API_KEY,
            session_id=str(uuid.uuid4()),
            system_message=system_message
        ).with_model("gemini", "gemini-3-flash-preview")
        
        # Send message
        user_message = UserMessage(text=metadata_text)
        response = await chat.send_message(user_message)
        
        # Parse JSON response
        import json
        
        # Extract JSON from response (may have markdown code blocks)
        json_match = re.search(r'\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}', response, re.DOTALL)
        if json_match:
            json_str = json_match.group(0)
            result = json.loads(json_str)
        else:
            result = json.loads(response)
        
        # Validate and return
        return AnalysisResult(
            summary=result.get('summary', 'No summary generated'),
            tags=result.get('tags', [])[:10],
            category=result.get('category', 'general'),
            confidence=result.get('confidence', 'low')
        )
        
    except Exception as e:
        logging.error(f"Error in Gemini analysis: {str(e)}")
        # Fallback response
        return AnalysisResult(
            summary="Unable to analyze content at this time",
            tags=["instagram", "social-media"],
            category="uncategorized",
            confidence="low"
        )

# Auth endpoints
@api_router.post("/auth/register", response_model=TokenResponse)
async def register(user: UserRegister):
    """Register new user with email domain validation"""
    # Validate email domain
    if not validate_email_domain(user.email):
        raise HTTPException(
            status_code=400,
            detail="Email must be from gmail.com, googlemail.com, outlook.com, or hotmail.com"
        )
    
    # Check if user exists
    existing_user = await db.users.find_one({'email': user.email}, {'_id': 0})
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    # Create user
    user_id = str(uuid.uuid4())
    hashed_pw = hash_password(user.password)
    
    user_doc = {
        'id': user_id,
        'email': user.email,
        'password': hashed_pw,
        'created_at': datetime.now(timezone.utc).isoformat()
    }
    
    await db.users.insert_one(user_doc)
    
    # Create token
    token = create_jwt_token(user_id, user.email)
    
    return TokenResponse(token=token, email=user.email)

@api_router.post("/auth/login", response_model=TokenResponse)
async def login(user: UserLogin):
    """Login user"""
    # Find user
    user_doc = await db.users.find_one({'email': user.email}, {'_id': 0})
    if not user_doc:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    # Verify password
    if not verify_password(user.password, user_doc['password']):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    # Create token
    token = create_jwt_token(user_doc['id'], user_doc['email'])
    
    return TokenResponse(token=token, email=user.email)

# Analysis endpoint
@api_router.post("/analyze", response_model=AnalysisResult)
async def analyze_instagram_post(request: AnalyzeRequest, user_id: str = Depends(get_current_user)):
    """Analyze Instagram post metadata with AI"""
    # Extract metadata
    metadata = await extract_instagram_metadata(request.url)
    
    # Analyze with Gemini
    result = await analyze_with_gemini(metadata)
    
    return result

# Saved links endpoints
@api_router.post("/links", response_model=SavedLinkResponse)
async def save_link(request: SaveLinkRequest, user_id: str = Depends(get_current_user)):
    """Save analyzed link"""
    link = SavedLink(
        user_id=user_id,
        original_url=request.url,
        summary=request.summary,
        tags=request.tags,
        category=request.category,
        confidence=request.confidence
    )
    
    doc = link.model_dump()
    doc['created_at'] = doc['created_at'].isoformat()
    
    await db.saved_links.insert_one(doc)
    
    return SavedLinkResponse(
        id=link.id,
        original_url=link.original_url,
        summary=link.summary,
        tags=link.tags,
        category=link.category,
        confidence=link.confidence,
        created_at=doc['created_at']
    )

@api_router.get("/links", response_model=List[SavedLinkResponse])
async def get_links(
    user_id: str = Depends(get_current_user),
    search: Optional[str] = None,
    tag: Optional[str] = None,
    category: Optional[str] = None
):
    """Get user's saved links with optional filters"""
    query = {'user_id': user_id}
    
    # Apply filters
    if search:
        query['$or'] = [
            {'summary': {'$regex': search, '$options': 'i'}},
            {'tags': {'$regex': search, '$options': 'i'}}
        ]
    
    if tag:
        query['tags'] = tag
    
    if category:
        query['category'] = category
    
    # Fetch links (exclude MongoDB _id)
    links = await db.saved_links.find(query, {'_id': 0}).sort('created_at', -1).to_list(1000)
    
    # Convert to response format
    return [
        SavedLinkResponse(
            id=link['id'],
            original_url=link['original_url'],
            summary=link['summary'],
            tags=link['tags'],
            category=link['category'],
            confidence=link['confidence'],
            created_at=link['created_at']
        )
        for link in links
    ]

@api_router.delete("/links/{link_id}")
async def delete_link(link_id: str, user_id: str = Depends(get_current_user)):
    """Delete a saved link"""
    result = await db.saved_links.delete_one({'id': link_id, 'user_id': user_id})
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Link not found")
    
    return {"message": "Link deleted"}

# Include the router in the main app
app.include_router(api_router)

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