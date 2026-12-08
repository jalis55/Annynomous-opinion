from django.contrib import admin

from .models import Comment, ContentReport, Post

admin.site.register(Post)
admin.site.register(Comment)


@admin.register(ContentReport)
class ContentReportAdmin(admin.ModelAdmin):
    list_display = ("id", "post", "comment", "created_at", "reviewed")
    list_filter = ("reviewed",)
    list_select_related = ("post", "comment", "comment__post")
    readonly_fields = ("post", "comment", "reason", "created_at")
    ordering = ("reviewed", "-created_at")

    def has_add_permission(self, request):
        return False
