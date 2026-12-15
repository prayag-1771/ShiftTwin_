# Working from your fork

## Set up once

1. Press **Fork** on https://github.com/prayag-1771/ShiftTwin.
2. Clone **your** fork and link the main repo:

```bash
git clone https://github.com/YOUR-USERNAME/ShiftTwin.git
cd ShiftTwin
git remote add upstream https://github.com/prayag-1771/ShiftTwin.git
```

3. Install Python 3.11 or newer, then only your own module:

```bash
python -m venv .venv
source .venv/bin/activate                        # Windows: .venv\Scripts\activate
pip install -e contracts -e "vision[dev,video]"                          # Rishabh
pip install -e contracts -e engine -e vision -e "advisor[dev]" -e "api[dev]"   # Arnav
```

Veer doesn't need Python. Editing on the GitHub website is fine.

## Each piece of work

```bash
git checkout main
git pull upstream main                # get everyone's latest work
git checkout -b vision/find-lifts     # folder/what-you-are-doing
# ...work, then...
pytest vision                         # use your own folder name
git add vision
git commit -m "Find where each lift starts and ends"
git push -u origin vision/find-lifts
```

Open a pull request into `prayag-1771/ShiftTwin` `main`. Keep it small: one
finished function beats a week of work in one go.

## Reading the tests

| You see | It means |
|---|---|
| `xfailed` | Nobody has written that function yet |
| `xpassed` or `passed` | It works |
| `failed` | It is written, but the answer is wrong |

Your folder is done when nothing is left as `xfailed` or `failed`. Please don't
edit a test to make it pass. If a test looks wrong, ask in the group.

## Never commit

- **Videos or photos of people.** This repo is public. Use the shared drive.
- **Keys or passwords.** Put them in `.env`, which git ignores.
- **Roll numbers, phone numbers or email addresses.**

## If something breaks

**Windows says "An Application Control policy has blocked this file" for
SQLAlchemy.** Install the version without compiled files:

```bash
pip download --no-deps --only-binary=:all: --platform any --python-version 3.11 --implementation py --abi none -d wheels sqlalchemy
pip install --force-reinstall --no-deps wheels/sqlalchemy-*-py3-none-any.whl
```

**A contract test says the schema is out of date.** Run
`python -m shifttwin_contracts.export`.
