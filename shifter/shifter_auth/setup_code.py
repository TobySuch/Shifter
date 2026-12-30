"""First-time setup is protected by a code that only appears in the logs.

The code is also what stops two requests both creating an admin: it is deleted
in the same transaction that creates the user, so only one of them can get it.
"""

import secrets

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils.crypto import constant_time_compare

from .middleware import is_first_time_setup_required
from .models import SetupCode

# Leaves out 0, O, 1, I and L, which are easy to mistake for each other.
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def format_setup_code(characters):
    return f"{characters[:3]}-{characters[3:]}"


def normalise_setup_code(code):
    """Accept the code in either case, with or without the hyphen."""
    return format_setup_code("".join(code.split()).replace("-", "").upper())


def generate_setup_code():
    return format_setup_code(
        "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
    )


def get_or_create_setup_code():
    """Return the code and whether it has just been created."""
    setup_code, created = SetupCode.objects.get_or_create(
        pk=1, defaults={"code": generate_setup_code()}
    )
    return setup_code.code, created


def is_valid_setup_code(code):
    setup_code = SetupCode.objects.filter(pk=1).first()
    return setup_code is not None and constant_time_compare(
        code, setup_code.code
    )


def create_first_admin(code, email, password):
    """Use up the setup code to create the first admin.

    Returns None if the code has already been used or a user now exists.
    """
    User = get_user_model()
    user = User(
        email=User.objects.normalize_email(email),
        is_staff=True,
        is_superuser=True,
    )
    # Hash outside the transaction to keep the database locked briefly.
    user.set_password(password)

    with transaction.atomic():
        # Deleting first is what serialises concurrent requests, on both
        # SQLite and PostgreSQL: only one of them can delete the row.
        deleted, _ = SetupCode.objects.filter(pk=1, code=code).delete()
        if not deleted or not is_first_time_setup_required():
            return None
        user.save()

    return user
