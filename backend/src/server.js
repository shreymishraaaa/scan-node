require('dotenv').config();

const app = require('./App');

const PORT = process.env.PORT || 5001;

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be set to a random value of at least 32 characters');
}

app.listen(PORT, () => {
  console.log(`ScanNode server running on port ${PORT}`);
});
