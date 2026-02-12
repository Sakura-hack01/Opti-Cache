from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Optional, List
import os
from engine.predictor import CachePredictor
from datetime import datetime

app = FastAPI(
    title="Opti-Cache ML Engine",
    description="Bayesian Optimization-based predictive caching engine",
    version="1.0.0"
)

# Initialize predictor
MONGODB_URI = os.getenv('MONGODB_URI', 'mongodb://localhost:27017/opticache')
predictor = CachePredictor(MONGODB_URI)


class PredictionRequest(BaseModel):
    user_id: str
    session_id: str
    current_resource: Optional[str] = None
    resource_type: str = "materials"
    top_k: int = 3


class PredictionResponse(BaseModel):
    user_id: str
    session_id: str
    predictions: List[dict]
    timestamp: str


@app.get("/")
async def root():
    """Health check endpoint"""
    return {
        "service": "Opti-Cache ML Engine",
        "status": "running",
        "version": "1.0.0",
        "timestamp": datetime.utcnow().isoformat()
    }


@app.get("/health")
async def health_check():
    """Detailed health check"""
    try:
        # Test MongoDB connection
        predictor.access_logs.find_one()
        db_status = "connected"
    except Exception as e:
        db_status = f"error: {str(e)}"
    
    return {
        "status": "healthy",
        "database": db_status,
        "model_status": "ready" if predictor.optimizer.model is not None else "untrained",
        "last_train_time": predictor.last_train_time.isoformat() if predictor.last_train_time else None,
        "timestamp": datetime.utcnow().isoformat()
    }


@app.post("/predict", response_model=PredictionResponse)
async def predict_next_access(request: PredictionRequest):
    """
    Predict which resources the user is likely to access next
    
    This endpoint uses Bayesian Optimization to predict the most likely
    resources a user will request based on their access patterns.
    """
    try:
        predictions = predictor.predict_next_resources(
            user_id=request.user_id,
            session_id=request.session_id,
            current_resource=request.current_resource,
            top_k=request.top_k
        )
        
        return PredictionResponse(
            user_id=request.user_id,
            session_id=request.session_id,
            predictions=predictions,
            timestamp=datetime.utcnow().isoformat()
        )
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {str(e)}")


@app.post("/train/{user_id}")
async def train_model(user_id: str):
    """
    Manually trigger model training for a specific user
    """
    try:
        success = predictor.train_model(user_id)
        
        if success:
            return {
                "success": True,
                "message": f"Model trained successfully for user {user_id}",
                "timestamp": datetime.utcnow().isoformat()
            }
        else:
            return {
                "success": False,
                "message": "Not enough data to train model",
                "timestamp": datetime.utcnow().isoformat()
            }
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Training failed: {str(e)}")


@app.get("/stats/{user_id}")
async def get_user_stats(user_id: str):
    """
    Get access statistics for a specific user
    """
    try:
        history = predictor.get_user_access_history(user_id, session_id='all', lookback_hours=24)
        
        unique_resources = set([log['resourceId'] for log in history])
        cache_hits = sum(1 for log in history if log.get('cacheHit', False))
        
        return {
            "user_id": user_id,
            "total_requests": len(history),
            "unique_resources": len(unique_resources),
            "cache_hits": cache_hits,
            "cache_hit_rate": f"{(cache_hits / len(history) * 100):.2f}%" if len(history) > 0 else "0%",
            "model_trained": predictor.optimizer.model is not None,
            "timestamp": datetime.utcnow().isoformat()
        }
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Stats retrieval failed: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
