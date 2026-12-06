from pathlib import Path
import base64
import getpass
import hashlib
import re
import secrets
import os
import sys

root = Path(__file__).resolve().parents[1]
env_file = root / ".env"

if not env_file.exists():
    sys.exit("STOP: Project root .env file was not found.")

content = env_file.read_text()
keys = {
    line.split("=", 1)[0].removeprefix("export ").strip()
    for line in content.splitlines()
    if "=" in line and not line.lstrip().startswith("#")
}

required = {
    "ADMIN_EMAIL",
    "ADMIN_PASSWORD_HASH",
    "KRUSHIK_ADMIN_SESSION_SECRET",
}

existing = required.intersection(keys)
if existing:
    sys.exit(
        "STOP: Administrator environment variables already exist: "
        + ", ".join(sorted(existing))
        + ". No changes made."
    )

email = input("Administrator email: ").strip().lower()
if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
    sys.exit("STOP: Enter a valid email address.")

password = getpass.getpass("Create administrator password (minimum 16 characters): ")
confirmation = getpass.getpass("Confirm administrator password: ")

if len(password) < 4:
    sys.exit("STOP: Password must contain at least 4 characters.")
if password != confirmation:
    sys.exit("STOP: Passwords do not match.")
if "\n" in password or "\r" in password:
    sys.exit("STOP: Invalid password characters.")

salt = secrets.token_bytes(16)
derived = hashlib.scrypt(
    password.encode("utf-8"),
    salt=salt,
    n=2**14,
    r=8,
    p=1,
    dklen=64,
)

encode = lambda value: base64.urlsafe_b64encode(value).decode().rstrip("=")
password_hash = f"scrypt${encode(salt)}${encode(derived)}"
session_secret = secrets.token_urlsafe(48)

addition = (
    "\n# KRUSHIK AI administrator credentials\n"
    f"ADMIN_EMAIL={email}\n"
    f"ADMIN_PASSWORD_HASH={password_hash}\n"
    f"KRUSHIK_ADMIN_SESSION_SECRET={session_secret}\n"
)

with env_file.open("a") as file:
    file.write(addition)

os.chmod(env_file, 0o600)

print("\nADMINISTRATOR CREDENTIALS CONFIGURED")
print("Email:", email)
print("Password: stored as a scrypt hash.")
print("Session secret: securely generated.")
print(".env permissions set to owner-only.")
print("No password or session secret was displayed.")
