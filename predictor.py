from datetime import datetime, timedelta
from pymongo import MongoClient
import os
from typing import List, Dict
from .bayesian_optimizer import BayesianOptimizer
import numpy as np


class CachePredictor:
    """
    Predicts which resources should be pre-cached based on user behavior
    """
    
    def __init__(self, mongodb_uri: str):
        self.client = MongoClient(mongodb_uri)
        self.db = self.client.opticache
        self.access_logs = self.db.accesslogs
        self.optimizer = BayesianOptimizer()
        self.last_train_time = None
        self.train_interval = timedelta(minutes=5)  # Retrain every 5 minutes
        
    def get_user_access_history(self, user_id: str, session_id: str, lookback_hours: int = 24):
        """
        Retrieve user's access history from MongoDB
        """
        cutoff_time = datetime.utcnow() - timedelta(hours=lookback_hours)
        
        logs = list(self.access_logs.find({
            'userId': user_id,
            'timestamp': {'$gte': cutoff_time}
        }).sort('timestamp', -1).limit(100))
        
        return logs
    
    def extract_features_for_resource(self, resource_id: str, user_history: List[Dict], 
                                     current_time: datetime = None):
        """
        Extract feature vector for a specific resource based on user history
        
        Features:
        1. Time since last access (hours, normalized to 0-1)
        2. Access frequency (count, normalized)
        3. Time of day (0-1, representing hour/24)
        4. Sequence position (recency rank, normalized)
        """
        if current_time is None:
            current_time = datetime.utcnow()
        
        # Find accesses to this resource
        resource_accesses = [log for log in user_history if log.get('resourceId') == resource_id]
        
        if len(resource_accesses) == 0:
            # Never accessed before - return default features
            return [1.0, 0.0, current_time.hour / 24.0, 1.0]
        
        # 1. Time since last access
        last_access = resource_accesses[0]['timestamp']
        hours_since_access = (current_time - last_access).total_seconds() / 3600
        time_since_last = min(hours_since_access / 24.0, 1.0)  # Normalize to 0-1 (max 24 hours)
        
        # 2. Access frequency
        frequency = len(resource_accesses)
        frequency_normalized = min(frequency / 10.0, 1.0)  # Normalize (cap at 10 accesses)
        
        # 3. Time of day
        time_of_day = current_time.hour / 24.0
        
        # 4. Sequence position (how recent in the access pattern)
        try:
            position = next(i for i, log in enumerate(user_history) if log.get('resourceId') == resource_id)
            sequence_position = 1.0 - (position / len(user_history))
        except StopIteration:
            sequence_position = 0.0
        
        return [time_since_last, frequency_normalized, time_of_day, sequence_position]
    
    def train_model(self, user_id: str):
        """
        Train the Bayesian model on user's historical access patterns
        """
        # Get historical data
        history = self.get_user_access_history(user_id, session_id='all', lookback_hours=72)
        
        if len(history) < 10:
            print(f"Not enough data to train for user {user_id}")
            return False
        
        # Build training dataset
        X_train = []
        y_train = []
        
        # Use sliding window approach
        for i in range(len(history) - 1):
            current_log = history[i]
            next_log = history[i + 1] if i + 1 < len(history) else None
            
            # Get all unique resources accessed before this point
            previous_logs = history[i+1:]
            unique_resources = list(set([log['resourceId'] for log in previous_logs]))
            
            for resource_id in unique_resources[:20]:  # Limit to 20 candidates
                features = self.extract_features_for_resource(
                    resource_id, 
                    previous_logs,
                    current_log['timestamp']
                )
                
                # Label: 1 if this resource was accessed next, 0 otherwise
                label = 1.0 if (next_log and next_log['resourceId'] == resource_id) else 0.0
                
                X_train.append(features)
                y_train.append(label)
        
        # Train the model
        if len(X_train) > 0:
            success = self.optimizer.train(X_train, y_train)
            if success:
                self.last_train_time = datetime.utcnow()
                print(f"✅ Model trained successfully for user {user_id} with {len(X_train)} samples")
            return success
        
        return False
    
    def predict_next_resources(self, user_id: str, session_id: str, 
                               current_resource: str = None, top_k: int = 3):
        """
        Predict which resources the user is likely to access next
        
        Returns:
            List of {resource_id, probability} dictionaries
        """
        # Check if we need to retrain
        if (self.last_train_time is None or 
            datetime.utcnow() - self.last_train_time > self.train_interval):
            self.train_model(user_id)
        
        # Get user's access history
        history = self.get_user_access_history(user_id, session_id)
        
        if len(history) == 0:
            return []
        
        # Get candidate resources (resources accessed in the past)
        unique_resources = list(set([log['resourceId'] for log in history]))
        
        # Remove current resource from candidates
        if current_resource and current_resource in unique_resources:
            unique_resources.remove(current_resource)
        
        # Extract features for all candidates
        candidate_features = []
        for resource_id in unique_resources:
            features = self.extract_features_for_resource(resource_id, history)
            candidate_features.append(features)
        
        # Get predictions
        if len(candidate_features) == 0:
            return []
        
        top_indices, top_probs = self.optimizer.optimize_next_access(
            candidate_features, 
            top_k=min(top_k, len(candidate_features))
        )
        
        # Build result
        predictions = []
        for idx, prob in zip(top_indices, top_probs):
            predictions.append({
                'resource_id': unique_resources[idx],
                'probability': float(prob),
                'features': candidate_features[idx]
            })
        
        return predictions
