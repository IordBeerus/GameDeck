// Integration tests use a separate database (DATABASE_URL_TEST) so they never touch dev data.
if (process.env.DATABASE_URL_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
process.env.GITHUB_TOKEN = "";
