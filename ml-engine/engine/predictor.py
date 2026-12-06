from datetime import datetime, timedelta, timezone
from typing import List, Dict
from pymongo import MongoClient
from .bayesian_optimizer import BayesianOptimizer


def _utc_now():
    """Return naive UTC datetime compatible with MongoDB timestamps."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class CachePredictor:
    """
    Predicts which resources should be pre-cached based on user behavior.
    """

    def __init__(self, mongodb_uri: str):
        self.client = MongoClient(mongodb_uri)
        self.db = self.client.opticache
        self.access_logs = self.db.accesslogs
        self.optimizer = BayesianOptimizer()
        self.last_train_time = None
        self.train_interval = timedelta(minutes=5)

    def get_user_access_history(self, user_id: str, session_id: str, lookback_hours: int = 24):
        """
        Retrieve user's access history from MongoDB (newest first).
        """
        cutoff_time = _utc_now() - timedelta(hours=lookback_hours)

        logs = list(
            self.access_logs.find({
                'userId': user_id,
                'timestamp': {'$gte': cutoff_time}
            }).sort('timestamp', -1).limit(100)
        )
        return logs

    def extract_features_for_resource(self, resource_id: str, user_history: List[Dict],
                                      current_time: datetime = None):
        """
        Extract normalized 4D feature vector for a resource:
        1. Time since last access (hours / 24, clamped to [0, 1])
        2. Access frequency (count / 10, clamped to [0, 1])
        3. Time of day (hour / 24)
        4. Sequence position (recency rank in history)
        """
        if current_time is None:
            current_time = _utc_now()

        resource_accesses = [log for log in user_history if log.get('resourceId') == resource_id]

        if len(resource_accesses) == 0:
            return [1.0, 0.0, current_time.hour / 24.0, 1.0]

        last_access = resource_accesses[0]['timestamp']
        hours_since_access = max(0.0, (current_time - last_access).total_seconds() / 3600.0)
        time_since_last = min(hours_since_access / 24.0, 1.0)

        frequency_normalized = min(len(resource_accesses) / 10.0, 1.0)
        time_of_day = current_time.hour / 24.0

        try:
            position = next(i for i, log in enumerate(user_history) if log.get('resourceId') == resource_id)
            sequence_position = 1.0 - (position / len(user_history))
        except StopIteration:
            sequence_position = 0.0

        return [time_since_last, frequency_normalized, time_of_day, sequence_position]

    def train_model(self, user_id: str):
        """
        Train the Bayesian model on user's historical access patterns.
        History is ordered newest-first, so history[i] occurs after history[i+1:].
        """
        history = self.get_user_access_history(user_id, session_id='all', lookback_hours=72)

        if len(history) < 10:
            print(f"Not enough data to train for user {user_id}")
            return False

        X_train = []
        y_train = []

        for i in range(len(history) - 1):
            current_log = history[i]
            previous_logs = history[i + 1:]

            unique_resources = list({log['resourceId'] for log in previous_logs})
            if not unique_resources:
                continue

            for resource_id in unique_resources[:20]:
                features = self.extract_features_for_resource(
                    resource_id,
                    previous_logs,
                    current_log['timestamp']
                )
                label = 1.0 if current_log['resourceId'] == resource_id else 0.0
                X_train.append(features)
                y_train.append(label)

        if len(X_train) > 0:
            success = self.optimizer.train(X_train, y_train)
            if success:
                self.last_train_time = _utc_now()
                print(f"✅ Model trained successfully for user {user_id} with {len(X_train)} samples")
            return success

        return False

    def predict_next_resources(self, user_id: str, session_id: str,
                               current_resource: str = None, top_k: int = 3):
        """
        Predict which resources the user is likely to access next.
        """
        if (self.last_train_time is None or
                _utc_now() - self.last_train_time > self.train_interval):
            self.train_model(user_id)

        history = self.get_user_access_history(user_id, session_id)
        if len(history) == 0:
            return []

        unique_resources = list({log['resourceId'] for log in history})
        if current_resource and current_resource in unique_resources:
            unique_resources.remove(current_resource)

        if len(unique_resources) == 0:
            return []

        candidate_features = [
            self.extract_features_for_resource(resource_id, history)
            for resource_id in unique_resources
        ]

        top_indices, top_probs = self.optimizer.optimize_next_access(
            candidate_features,
            top_k=min(top_k, len(candidate_features))
        )

        predictions = []
        for idx, prob in zip(top_indices, top_probs):
            predictions.append({
                'resource_id': unique_resources[idx],
                'probability': float(prob),
                'features': candidate_features[idx]
            })

        return predictions
