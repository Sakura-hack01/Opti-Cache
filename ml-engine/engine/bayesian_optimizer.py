import math
import torch
from botorch.models import SingleTaskGP
from gpytorch.mlls import ExactMarginalLogLikelihood
from botorch.acquisition import UpperConfidenceBound
import numpy as np

try:
    from botorch.fit import fit_gpytorch_mll
except ImportError:  # Fallback for older BoTorch releases
    from botorch.fit import fit_gpytorch_model as fit_gpytorch_mll


class BayesianOptimizer:
    """
    Bayesian Optimizer for predicting cache access probability.
    Uses a Gaussian Process surrogate with BoTorch and UCB acquisition.
    """

    def __init__(self):
        self.model = None
        self.train_x = None
        self.train_y = None
        self.x_mean = None
        self.x_std = None

    def prepare_features(self, access_logs):
        """
        Convert access logs into 4D feature vectors:
        1. Time since last access (normalized)
        2. Access frequency (normalized)
        3. Time of day (normalized 0-1)
        4. Sequence position (normalized recency)
        """
        features = []
        for log in access_logs:
            features.append([
                log.get('time_since_last_access', 0.0),
                log.get('frequency', 0.0),
                log.get('time_of_day', 0.0),
                log.get('sequence_position', 0.0),
            ])
        return np.array(features, dtype=np.float64)

    def train(self, access_patterns, access_outcomes):
        """
        Train the Gaussian Process model on behavioral feature vectors.

        Args:
            access_patterns: Sequence of 4D feature vectors
            access_outcomes: Sequence of 1.0/0.0 outcomes indicating access
        """
        if len(access_patterns) < 3:
            return False

        raw_x = torch.tensor(access_patterns, dtype=torch.float64)
        self.train_y = torch.tensor(access_outcomes, dtype=torch.float64).unsqueeze(-1)

        # Persist raw feature normalization stats for inference
        self.x_mean = raw_x.mean(dim=0)
        self.x_std = raw_x.std(dim=0) + 1e-8
        self.train_x = (raw_x - self.x_mean) / self.x_std

        self.model = SingleTaskGP(self.train_x, self.train_y)
        mll = ExactMarginalLogLikelihood(self.model.likelihood, self.model)

        try:
            fit_gpytorch_mll(mll)
            return True
        except Exception as exc:
            print(f"Model training failed: {exc}")
            self.model = None
            return False

    def _predict_posterior(self, feature_vector):
        if self.model is None or self.x_mean is None or self.x_std is None:
            return 0.0, 1.0, 0.5

        x_test = torch.tensor([feature_vector], dtype=torch.float64)
        x_test = (x_test - self.x_mean) / self.x_std

        self.model.eval()
        with torch.no_grad():
            posterior = self.model.posterior(x_test)
            mean = posterior.mean.item()
            std = max(posterior.variance.clamp_min(1e-8).sqrt().item(), 1e-4)
            probability = torch.sigmoid(posterior.mean).item()

        return mean, std, probability

    def predict_probability(self, feature_vector):
        """
        Predict calibrated probability of access (0-1) for a single feature vector.
        """
        _, _, probability = self._predict_posterior(feature_vector)
        return probability

    def optimize_next_access(self, candidate_features, top_k=3, beta=2.0):
        """
        Rank candidate resources via Upper Confidence Bound acquisition while
        returning calibrated access probabilities for each selected resource.
        """
        if self.model is None or len(candidate_features) == 0:
            return [], []

        probabilities = []
        ucb_scores = []
        sqrt_beta = math.sqrt(beta)

        for features in candidate_features:
            mean, std, prob = self._predict_posterior(features)
            probabilities.append(prob)
            ucb_scores.append(mean + sqrt_beta * std)

        top_indices = np.argsort(ucb_scores)[-top_k:][::-1]
        top_probs = [probabilities[i] for i in top_indices]

        return top_indices.tolist(), top_probs

    def get_acquisition_function(self, beta=2.0):
        """
        Get BoTorch Upper Confidence Bound acquisition function.
        Higher beta encourages exploration of uncertain candidates.
        """
        if self.model is None:
            return None

        return UpperConfidenceBound(self.model, beta=beta)
