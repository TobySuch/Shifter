from django.core.management.base import BaseCommand

from shifter_auth.middleware import is_first_time_setup_required
from shifter_auth.models import SetupCode
from shifter_auth.setup_code import get_or_create_setup_code


class Command(BaseCommand):
    help = "Print the first-time setup code, if setup has not been completed."

    def handle(self, *args, **options):
        if not is_first_time_setup_required():
            SetupCode.objects.all().delete()
            return

        code, _ = get_or_create_setup_code()
        self.stdout.write(
            "\n"
            "============================================================\n"
            f" First-time setup code: {code}\n"
            " Enter this on the setup page to create the admin user.\n"
            "============================================================\n"
        )
