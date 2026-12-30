import tempfile
from datetime import timedelta
from shutil import rmtree
from typing import ClassVar

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import (
    Client,
    TestCase,
    TransactionTestCase,
    override_settings,
)
from django.urls import reverse
from django.utils import timezone

from shifter_files.models import FileUpload

from .test_expiry_tasks import scheduled_deletions

PASSWORD = "mytemporarypassword"


def make_file(owner, expiry_datetime):
    return FileUpload.objects.create(
        owner=owner,
        file_content=SimpleUploadedFile("a.txt", b"hello"),
        upload_datetime=timezone.now(),
        expiry_datetime=expiry_datetime,
        filename="a.txt",
    )


@override_settings(MEDIA_ROOT=tempfile.mkdtemp())
class UserDeletionFileCleanupTestCase(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user("iama@test.com", PASSWORD)
        self.staff = User.objects.create_user(
            "staff@test.com", PASSWORD, is_staff=True
        )

    def tearDown(self):
        rmtree(settings.MEDIA_ROOT, ignore_errors=True)

    def make_files(self):
        """One file which never expires and one which expires later."""
        with self.captureOnCommitCallbacks(execute=True):
            return [
                make_file(self.user, None),
                make_file(self.user, timezone.now() + timedelta(days=7)),
            ]

    def assert_deletion_scheduled(self, files):
        for file_upload in files:
            file_upload.refresh_from_db()
            self.assertTrue(file_upload.is_expired())
        self.assertEqual(
            scheduled_deletions(),
            sorted((f.pk, f.expiry_datetime) for f in files),
        )

    def test_delete_view_schedules_deletion_of_files(self):
        files = self.make_files()
        client = Client()
        client.login(email="staff@test.com", password=PASSWORD)

        with self.captureOnCommitCallbacks(execute=True):
            client.post(
                reverse("shifter_auth:user-delete", args=[self.user.pk])
            )

        self.assert_deletion_scheduled(files)

    def test_deleting_user_elsewhere_schedules_deletion_of_files(self):
        """e.g. from the Django admin or a shell."""
        files = self.make_files()

        with self.captureOnCommitCallbacks(execute=True):
            self.user.delete()

        self.assert_deletion_scheduled(files)

    def test_deleting_user_leaves_other_files_alone(self):
        with self.captureOnCommitCallbacks(execute=True):
            other = make_file(self.staff, None)
            self.user.delete()

        other.refresh_from_db()
        self.assertIsNone(other.expiry_datetime)


@override_settings(MEDIA_ROOT=tempfile.mkdtemp())
class SweepOrphanedFilesMigrationTestCase(TransactionTestCase):
    before: ClassVar[list] = [("shifter_files", "0004_chunkedupload")]
    after: ClassVar[list] = [("shifter_files", "0005_delete_orphaned_files")]

    def tearDown(self):
        self.migrate(self.after)
        rmtree(settings.MEDIA_ROOT, ignore_errors=True)

    def migrate(self, target):
        MigrationExecutor(connection).migrate(target)

    def test_deletes_ownerless_and_expired_files(self):
        self.migrate(self.before)
        user = get_user_model().objects.create_user("iama@test.com", PASSWORD)
        past = timezone.now() - timedelta(days=1)
        future = timezone.now() + timedelta(days=1)
        removed = [
            make_file(None, None),
            make_file(None, past),
            make_file(None, future),
            make_file(user, past),
        ]
        kept = [make_file(user, None), make_file(user, future)]

        self.migrate(self.after)

        self.assertQuerySetEqual(
            FileUpload.objects.order_by("pk"), kept, ordered=True
        )
        storage = FileUpload._meta.get_field("file_content").storage
        for file_upload in removed:
            self.assertFalse(storage.exists(file_upload.file_content.name))
        for file_upload in kept:
            self.assertTrue(storage.exists(file_upload.file_content.name))
