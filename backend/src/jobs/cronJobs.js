const cron = require('node-cron');
const { getConnection } = require('../config/db');
const { logInfo, logError } = require('../utils/logger');

async function autoCheckoutJob() {
  const conn = await getConnection();
  try {
    // Find checked_in sessions where booking end_time + 15 mins grace period has passed
    const [expiredSessions] = await conn.query(
      `SELECT c.id, c.booking_id, b.room_id
       FROM checkins c
       JOIN bookings b ON c.booking_id = b.id
       WHERE c.status = 'checked_in'
       AND TIMESTAMPADD(MINUTE, 15, b.end_time) <= NOW()`
    );

    for (const session of expiredSessions) {
      await conn.query(
        "UPDATE checkins SET checkout_time = NOW(), status = 'auto_closed', source = 'automatic' WHERE id = ?",
        [session.id]
      );
      logInfo(`Auto closed expired checkin session #${session.id} for booking #${session.booking_id}`);
    }
  } catch (err) {
    logError('Error in autoCheckoutJob:', err);
  } finally {
    conn.release();
  }
}

async function notificationOutboxWorkerJob() {
  const conn = await getConnection();
  try {
    const [outboxItems] = await conn.query(
      `SELECT * FROM notification_outbox
       WHERE status = 'queued' OR (status = 'failed' AND retry_count < 5 AND (next_try_at IS NULL OR next_try_at <= NOW()))
       LIMIT 20`
    );

    for (const item of outboxItems) {
      try {
        const payload = typeof item.payload === 'string' ? JSON.parse(item.payload) : item.payload;

        // If target notification record exists, create or update notification
        if (payload.user_id && payload.title) {
          await conn.query(
            `INSERT INTO notifications (user_id, title, message, target_screen, target_id)
             VALUES (?, ?, ?, ?, ?)`,
            [payload.user_id, payload.title, payload.message, payload.target_screen || null, payload.target_id || null]
          );
        }

        await conn.query(
          "UPDATE notification_outbox SET status = 'sent' WHERE id = ?",
          [item.id]
        );

        await conn.query(
          "INSERT INTO notification_logs (notification_id, channel, status) VALUES (?, ?, 'sent')",
          [item.notification_id || null, item.channel]
        );
      } catch (err) {
        const newRetry = item.retry_count + 1;
        const nextTry = new Date(Date.now() + Math.pow(2, newRetry) * 60 * 1000); // Exponential backoff

        await conn.query(
          `UPDATE notification_outbox SET status = 'failed', retry_count = ?, next_try_at = ? WHERE id = ?`,
          [newRetry, nextTry, item.id]
        );

        await conn.query(
          "INSERT INTO notification_logs (notification_id, channel, status, error_message) VALUES (?, ?, 'failed', ?)",
          [item.notification_id || null, item.channel, err.message]
        );
      }
    }
  } catch (err) {
    logError('Error in notificationOutboxWorkerJob:', err);
  } finally {
    conn.release();
  }
}

async function cleanExpiredTokensJob() {
  const conn = await getConnection();
  try {
    const [res] = await conn.query('DELETE FROM revoked_tokens WHERE expires_at <= NOW()');
    if (res.affectedRows > 0) {
      logInfo(`Cleaned ${res.affectedRows} expired revoked tokens.`);
    }
  } catch (err) {
    logError('Error in cleanExpiredTokensJob:', err);
  } finally {
    conn.release();
  }
}

function startCronJobs() {
  logInfo('Starting background cron jobs (node-cron)...');

  // Run every 2 minutes
  cron.schedule('*/2 * * * *', () => {
    autoCheckoutJob();
    notificationOutboxWorkerJob();
  });

  // Run every hour
  cron.schedule('0 * * * *', () => {
    cleanExpiredTokensJob();
  });
}

module.exports = {
  startCronJobs,
  autoCheckoutJob,
  notificationOutboxWorkerJob,
  cleanExpiredTokensJob
};
