'use strict';

const app = require('./src/app');
const { ensureDb, getDbMode } = require('./src/db');

const PORT = Number(process.env.PORT || 3000);

(async () => {
  try {
    await ensureDb();
    app.listen(PORT, () => {
      console.log(`PK Attendance running on http://localhost:${PORT} (DB: ${getDbMode()})`);
      console.log('Default Admin: marioescape9@gmail.com / prajwal@123');
    });
  } catch (err) {
    console.error('Failed to start PK Attendance:', err);
    process.exit(1);
  }
})();
