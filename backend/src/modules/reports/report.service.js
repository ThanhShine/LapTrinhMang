const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const { getConnection } = require('../../config/db');
const { logAudit } = require('../../utils/auditLogger');

async function getUsageStats({ buildingId, startDate, endDate }) {
  const conn = await getConnection();
  try {
    const where = ["b.status = 'approved'"];
    const params = [];

    if (buildingId) {
      where.push('r.building_id = ?');
      params.push(buildingId);
    }
    if (startDate) {
      where.push('b.start_time >= ?');
      params.push(`${startDate} 00:00:00`);
    }
    if (endDate) {
      where.push('b.end_time <= ?');
      params.push(`${endDate} 23:59:59`);
    }

    const whereClause = `WHERE ${where.join(' AND ')}`;

    const [rows] = await conn.query(
      `SELECT build.name as building_name, COUNT(b.id) as total_bookings,
              SUM(TIMESTAMPDIFF(HOUR, b.start_time, b.end_time)) as total_hours
       FROM bookings b
       JOIN rooms r ON b.room_id = r.id
       JOIN buildings build ON r.building_id = build.id
       ${whereClause}
       GROUP BY build.id, build.name`,
      params
    );

    return rows.map(r => ({
      building_name: r.building_name,
      total_bookings: parseInt(r.total_bookings || 0, 10),
      total_hours: parseInt(r.total_hours || 0, 10)
    }));
  } finally {
    conn.release();
  }
}

async function getIssueStats() {
  const conn = await getConnection();
  try {
    const [rows] = await conn.query(
      `SELECT status, severity, COUNT(*) as count
       FROM issues
       GROUP BY status, severity`
    );

    const [equipRows] = await conn.query(
      `SELECT ec.name as category_name, COUNT(i.id) as issue_count
       FROM issues i
       JOIN room_equipments re ON i.equipment_id = re.id
       JOIN equipment_categories ec ON re.category_id = ec.id
       GROUP BY ec.id, ec.name
       ORDER BY issue_count DESC
       LIMIT 5`
    );

    return {
      issue_breakdown: rows,
      most_frequent_broken_equipment: equipRows
    };
  } finally {
    conn.release();
  }
}

async function getAuditLogs(actorUser, { page = 1, limit = 20, userId, action, startTime, endTime }) {
  const conn = await getConnection();
  try {
    // Log that audit log viewing is being audited
    await logAudit(conn, actorUser, 'AUDIT_VIEW', 'audit_logs', null, null, null, null, 'Xem nhật ký hệ thống');

    const offset = (page - 1) * limit;
    const where = [];
    const params = [];

    if (userId) {
      where.push('actor_id = ?');
      params.push(userId);
    }
    if (action) {
      where.push('action LIKE ?');
      params.push(`%${action}%`);
    }
    if (startTime) {
      where.push('created_at >= ?');
      params.push(startTime);
    }
    if (endTime) {
      where.push('created_at <= ?');
      params.push(endTime);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const [countRows] = await conn.query(`SELECT COUNT(*) as total FROM audit_logs ${whereClause}`, params);
    const totalItems = countRows[0].total;

    const queryParams = [...params, parseInt(limit, 10), parseInt(offset, 10)];
    const [items] = await conn.query(
      `SELECT * FROM audit_logs ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      queryParams
    );

    return {
      items: items.map(log => ({
        id: log.id,
        actor_id: log.actor_id,
        actor_name: log.actor_name,
        action: log.action,
        target_type: log.target_type,
        target_id: log.target_id,
        before_data: log.before_data,
        after_data: log.after_data,
        ip_address: log.ip_address,
        reason: log.reason,
        created_at: log.created_at
      })),
      pagination: {
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        total_items: totalItems,
        total_pages: Math.ceil(totalItems / limit) || 1
      }
    };
  } finally {
    conn.release();
  }
}

function generatePdfReport(statsData, res) {
  const doc = new PDFDocument({ margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename=dau-rms-report.pdf');

  doc.pipe(res);

  doc.fontSize(20).text('DAU RMS - BÁO CÁO THỐNG KÊ SỬ DỤNG PHÒNG HỌC', { align: 'center' });
  doc.moveDown();
  doc.fontSize(12).text(`Ngày xuất báo cáo: ${new Date().toLocaleString()}`);
  doc.moveDown();

  doc.fontSize(14).text('1. Thống kê theo Tòa nhà:', { underline: true });
  doc.moveDown(0.5);

  statsData.forEach((item, index) => {
    doc.fontSize(12).text(`${index + 1}. ${item.building_name}: ${item.total_bookings} lượt đặt (${item.total_hours} giờ sử dụng)`);
  });

  doc.end();
}

async function generateExcelReport(statsData, res) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Thống kê phòng học');

  sheet.columns = [
    { header: 'STT', key: 'stt', width: 10 },
    { header: 'Tên Tòa nhà', key: 'building_name', width: 30 },
    { header: 'Tổng lượt đặt', key: 'total_bookings', width: 15 },
    { header: 'Tổng giờ sử dụng', key: 'total_hours', width: 20 }
  ];

  statsData.forEach((item, index) => {
    sheet.addRow({
      stt: index + 1,
      building_name: item.building_name,
      total_bookings: item.total_bookings,
      total_hours: item.total_hours
    });
  });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename=dau-rms-report.xlsx');

  await workbook.xlsx.write(res);
  res.end();
}

module.exports = {
  getUsageStats,
  getIssueStats,
  getAuditLogs,
  generatePdfReport,
  generateExcelReport
};
