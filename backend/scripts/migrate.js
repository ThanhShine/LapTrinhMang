const fs = require('fs');
const path = require('path');
const { getConnection } = require('../src/config/db');

async function runMigrations() {
  console.log('--- DAU RMS Database Migration ---');
  let connection;
  try {
    connection = await getConnection();
    const migrationsDir = path.join(__dirname, '../migrations');
    const files = fs.readdirSync(migrationsDir)
      .filter(f => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      console.log(`Executing migration: ${file}...`);
      const filePath = path.join(migrationsDir, file);
      const sqlContent = fs.readFileSync(filePath, 'utf8');

      // Split multiple SQL statements by semicolon
      const statements = sqlContent
        .split(';')
        .map(s => s.trim())
        .filter(s => s.length > 0);

      for (const statement of statements) {
        await connection.query(statement);
      }
      console.log(`Successfully applied: ${file}`);
    }
    console.log('--- All Migrations Completed Successfully! ---');
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exit(1);
  } finally {
    if (connection) connection.release();
    process.exit(0);
  }
}

runMigrations();
