from groq import APIError
from api.throttles import SubmissionThrottle
from rest_framework.views import APIView
from rest_framework.response import Response
from .serializers import PostContentSerializer
from .helpers import InvalidModerationResponse, check_content

# # Create your views here.
class PostCheckerView(APIView):
    throttle_classes = [SubmissionThrottle]

    def get(self, request, format=None):
        # Handle GET requests
        data = {"message": "This is a GET request"}
        return Response(data)
    def post(self, request, *args, **kwargs):
        serializer = PostContentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            result = check_content(serializer.validated_data["content"])
        except (APIError, InvalidModerationResponse):
            return Response(
                {"code": "moderation_unavailable", "message": "Content moderation is temporarily unavailable. Please try again shortly."},
                status=503,
            )

        if result is None:
            return Response(
                {"code": "moderation_not_configured", "message": "Content moderation is unavailable. Set GROQ_API_KEY in backend/.env and restart Django."},
                status=503,
            )

        return Response({"data": result}, status=200)
