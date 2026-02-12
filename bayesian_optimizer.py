import torch
import gpytorch
from botorch.models import SingleTaskGP
from botorch.fit import fit_gpytorch_model
from gpytorch.mlls import ExactMarginalLogLikelihood
from botorch.acquisition import UpperConfidenceBound
from botorch.optim import optimize_acqf
import numpy as np


class BayesianOptimizer:
    """
    Bayesian Optimizer for predicting cache access probability
    Uses Gaussian Process with BoTorch to model likelihood of resource access
    """
    
    def __init__(self):
        self.model = None
        self.train_x = None
        self.train_y = None
        
    def prepare_features(self, access_logs):
        """
        Convert access logs into feature vectors
        
        Features:
        1. Time since last access (normalized)
        2. Access frequency (count)
        3. Time of day (normalized 0-1)
        4. Sequence position
        """
        features = []
        
        for log in access_logs:
            feature_vector = [
                log.get('time_since_last_access', 0.0),
                log.get('frequency', 0.0),
                log.get('time_of_day', 0.0),
                log.get('sequence_position', 0.0),
            ]
            features.append(feature_vector)
        
        return np.array(features)
    
    def train(self, access_patterns, access_outcomes):
        """
        Train the Gaussian Process model
        
        Args:
            access_patterns: List of feature vectors (time_since_last, frequency, etc.)
            access_outcomes: List of 1/0 indicating if resource was accessed
        """
        if len(access_patterns) < 3:
            # Not enough data to train
            return False
        
        # Convert to PyTorch tensors
        self.train_x = torch.tensor(access_patterns, dtype=torch.float32)
        self.train_y = torch.tensor(access_outcomes, dtype=torch.float32).unsqueeze(-1)
        
        # Normalize inputs
        self.train_x = (self.train_x - self.train_x.mean(dim=0)) / (self.train_x.std(dim=0) + 1e-8)
        
        # Create Gaussian Process model
        self.model = SingleTaskGP(self.train_x, self.train_y)
        mll = ExactMarginalLogLikelihood(self.model.likelihood, self.model)
        
        try:
            # Fit the model
            fit_gpytorch_model(mll)
            return True
        except Exception as e:
            print(f"Model training failed: {e}")
            return False
    
    def predict_probability(self, feature_vector):
        """
        Predict probability of access for a given feature vector
        
        Args:
            feature_vector: Single feature vector [time_since_last, frequency, ...]
        
        Returns:
            Probability between 0 and 1
        """
        if self.model is None:
            # No model trained yet, return uniform probability
            return 0.5
        
        # Convert to tensor and normalize
        x_test = torch.tensor([feature_vector], dtype=torch.float32)
        x_test = (x_test - self.train_x.mean(dim=0)) / (self.train_x.std(dim=0) + 1e-8)
        
        # Make prediction
        self.model.eval()
        with torch.no_grad():
            posterior = self.model.posterior(x_test)
            mean = posterior.mean
            
            # Convert to probability using sigmoid
            probability = torch.sigmoid(mean).item()
        
        return probability
    
    def optimize_next_access(self, candidate_features, top_k=3):
        """
        Use acquisition function to find most likely next accesses
        
        Args:
            candidate_features: List of feature vectors for candidate resources
            top_k: Number of top predictions to return
        
        Returns:
            Indices of top k most likely resources and their probabilities
        """
        if self.model is None or len(candidate_features) == 0:
            return [], []
        
        probabilities = []
        for features in candidate_features:
            prob = self.predict_probability(features)
            probabilities.append(prob)
        
        # Get top k indices
        top_indices = np.argsort(probabilities)[-top_k:][::-1]
        top_probs = [probabilities[i] for i in top_indices]
        
        return top_indices.tolist(), top_probs
    
    def get_acquisition_function(self, beta=2.0):
        """
        Get Upper Confidence Bound acquisition function
        Higher beta = more exploration
        """
        if self.model is None:
            return None
        
        return UpperConfidenceBound(self.model, beta=beta)
