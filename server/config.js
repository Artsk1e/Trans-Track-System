const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const rawSecret = process.env.JWT_SECRET;
if (
  !rawSecret ||
  rawSecret.length < 32 ||
  rawSecret.includes('change_this') ||
  rawSecret.includes('super_secret')
) {
  throw new Error(
    'FATAL: JWT_SECRET must be set to a strong value (>= 32 chars, no placeholders) in server/.env or the environment (openssl rand -hex 32).'
  );
}

module.exports = {
  JWT_SECRET: rawSecret
};
