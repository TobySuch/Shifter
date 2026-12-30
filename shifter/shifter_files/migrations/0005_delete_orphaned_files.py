"""Delete files left behind by earlier user deletions.

Deleting a user used to mark their files as expired without scheduling the
deletion, so they could stay on disk. This removes every file with no owner
(its user has been deleted) and every file which has already expired.
"""

import logging

from django.db import migrations
from django.db.models import Q
from django.utils import timezone

logger = logging.getLogger(__name__)


def delete_orphaned_files(apps, schema_editor):
    FileUpload = apps.get_model("shifter_files", "FileUpload")
    now = timezone.now()
    orphaned = FileUpload.objects.filter(
        Q(owner__isnull=True) | Q(expiry_datetime__lte=now)
    )
    # Signals aren't sent for migration models, so remove each file from
    # storage here.
    for file_upload in orphaned.iterator():
        try:
            file_upload.file_content.delete(save=False)
        except OSError:
            # Don't stop Shifter starting. Keep the record, expired, so the
            # deletion is retried by the scheduled task.
            logger.exception(
                "Could not delete %s", file_upload.file_content.name
            )
            FileUpload.objects.filter(pk=file_upload.pk).update(
                expiry_datetime=now
            )
        else:
            file_upload.delete()


class Migration(migrations.Migration):
    dependencies = [
        ("shifter_files", "0004_chunkedupload"),
    ]

    operations = [
        migrations.RunPython(delete_orphaned_files, migrations.RunPython.noop),
    ]
