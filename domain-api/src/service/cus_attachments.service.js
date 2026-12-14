const connection = require('../app/database')
const { addDayToDay } = require('../utils/format-date')

class CusAttachmentsService {

  async create(cusAttachmentsInfo) {
    const { attachments, invoice_entity_id, userinfo, ...customerData } = cusAttachmentsInfo


    const [customers] = await connection.execute(
      'SELECT payment_cycle_days FROM customers WHERE id = ?',
      [cusAttachmentsInfo.id]
    )
    const payment_cycle_days = customers[0]?.payment_cycle_days || 0


    const attachment = attachments[0]
    const receivable_date = addDayToDay(new Date(), Number(payment_cycle_days))

    const sqlInsert = `
      INSERT INTO customer_attachments (
        customer_id, amount, period, filename, destination,
        mail_status, receivable_date, invoice_entity_id, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    const values = [
      cusAttachmentsInfo.id,
      attachment.amount || null,
      attachment.period || null,
      attachment.filename || null,
      attachment.destination || null,
      attachment.mail_status || 'unsent',
      receivable_date,
      invoice_entity_id || null,
      userinfo?.user_id || null
    ]

    const [result] = await connection.execute(sqlInsert, values)
    return { childInsertId: result.insertId }
  }


  async remove(id) {
    await connection.execute('DELETE FROM customer_attachments WHERE id = ?', [id])
  }


  async update(cusAttachmentId, cusAttachmentsInfo) {
    const { amount, period, filename, destination, mail_status, payment_status, amount_received, confirmed_date, receivable_date, invoice_entity_id } = cusAttachmentsInfo

    const updateFields = []
    const values = []

    if (amount !== undefined) {
      updateFields.push('amount = ?')
      values.push(amount)
    }
    if (period !== undefined) {
      updateFields.push('period = ?')
      values.push(period)
    }
    if (filename !== undefined) {
      updateFields.push('filename = ?')
      values.push(filename)
    }
    if (destination !== undefined) {
      updateFields.push('destination = ?')
      values.push(destination)
    }
    if (mail_status !== undefined) {
      updateFields.push('mail_status = ?')
      values.push(mail_status)
    }
    if (payment_status !== undefined) {
      updateFields.push('payment_status = ?')
      values.push(payment_status)
    }
    if (amount_received !== undefined) {
      updateFields.push('amount_received = ?')
      values.push(amount_received)
    }
    if (confirmed_date !== undefined) {
      updateFields.push('confirmed_date = ?')
      values.push(confirmed_date)
    }
    if (receivable_date !== undefined) {
      updateFields.push('receivable_date = ?')
      values.push(receivable_date)
    }
    if (invoice_entity_id !== undefined) {
      updateFields.push('invoice_entity_id = ?')
      values.push(invoice_entity_id)
    }

    if (updateFields.length > 0) {
      values.push(cusAttachmentId)
      const sql = `
        UPDATE customer_attachments
        SET ${updateFields.join(', ')}
        WHERE id = ?
      `
      await connection.execute(sql, values)
    }
  }


  // 按发票记录 id 查关联的开票主体（发邮件时以服务端数据为准：取主体名称与发件配置）
  async getEntityByAttachmentId(attachmentId) {
    const sql = `
      SELECT ie.*
      FROM customer_attachments AS ca
      LEFT JOIN invoice_entity AS ie ON ca.invoice_entity_id = ie.id
      WHERE ca.id = ?
      LIMIT 1
    `
    const [rows] = await connection.execute(sql, [attachmentId])
    return rows[0] || null
  }


  // 按发票记录 id 查客户配置的通知邮箱（type='normal'，发送时密送核对用，客户不可见）
  async getNotifyEmailsByAttachmentId(attachmentId) {
    const sql = `
      SELECT ce.email
      FROM customer_attachments AS ca
      LEFT JOIN customer_emails AS ce ON ca.customer_id = ce.customer_id AND ce.type = 'normal'
      WHERE ca.id = ?
    `
    const [rows] = await connection.execute(sql, [attachmentId])
    return rows.map(r => r.email).filter(Boolean)
  }


  // 收款管理对账单：上传入库 / 删除
  async createStatement(info) {
    const [result] = await connection.execute(
      `INSERT INTO customer_statements (customer_attachment_id, filename, mimetype, size, destination, thumbnail) VALUES (?, ?, ?, ?, ?, ?)`,
      [info.customer_attachment_id, info.filename, info.mimetype, info.size, info.destination, info.thumbnail || null]
    )
    return result
  }

  async removeStatement(id) {
    await connection.execute('DELETE FROM customer_statements WHERE id = ?', [id])
  }


  // 收款管理收款水单：上传入库 / 删除
  async createVoucher(info) {
    const [result] = await connection.execute(
      `INSERT INTO customer_vouchers (customer_attachment_id, filename, mimetype, size, destination, thumbnail) VALUES (?, ?, ?, ?, ?, ?)`,
      [info.customer_attachment_id, info.filename, info.mimetype, info.size, info.destination, info.thumbnail || null]
    )
    return result
  }

  async removeVoucher(id) {
    await connection.execute('DELETE FROM customer_vouchers WHERE id = ?', [id])
  }


  async list(cusAttachmentsInfo) {
    const { filters = {}, options = {} } = cusAttachmentsInfo
    const { page = 1, pageSize = 20, orderBy = 'id DESC' } = options


    const whereClauses = []
    const params = []

    for (const key in filters) {
      const value = filters[key]
      if (value === undefined || value === null) continue

      // 客户简称/全称联合模糊搜索（发票弹窗查找客户用）
      if (key === 'name_keyword') {
        whereClauses.push('(full_name LIKE ? OR short_name LIKE ?)')
        params.push(`%${value}%`, `%${value}%`)
        continue
      }

      if (Array.isArray(value) && value.length === 2) {
        whereClauses.push(`${key} BETWEEN ? AND ?`)
        params.push(value[0], value[1])
      } else {
        whereClauses.push(`${key} LIKE ?`)
        params.push(`%${value}%`)
      }
    }

    const whereSQL = whereClauses.length ? whereClauses.join(' AND ') : '1'
    const offset = (page - 1) * pageSize


    const sqlCustomers = `
      SELECT *
      FROM customers
      WHERE ${whereSQL}
      ORDER BY ${orderBy}
      LIMIT ${parseInt(pageSize)} OFFSET ${parseInt(offset)};
    `
    const [customers] = await connection.execute(sqlCustomers, params)

    if (customers.length === 0) {
      return {
        data: [],
        totalCount: 0,
        page,
        pageSize
      }
    }

    const customerIds = customers.map(c => c.id)


    const sqlAttachments = `
      SELECT * FROM customer_attachments
      WHERE customer_id IN (${customerIds.map(() => '?').join(',')})
      ORDER BY id DESC
    `
    const [attachments] = await connection.execute(sqlAttachments, customerIds)


    const attachmentMap = {}
    for (const att of attachments) {
      if (!attachmentMap[att.customer_id]) {
        attachmentMap[att.customer_id] = []
      }
      attachmentMap[att.customer_id].push(att)
    }


    const sqlEmails = `
      SELECT id, customer_id, email, remark, type FROM customer_emails
      WHERE customer_id IN (${customerIds.map(() => '?').join(',')})
    `
    const [emails] = await connection.execute(sqlEmails, customerIds)


    const emailMap = {}
    for (const email of emails) {
      if (!emailMap[email.customer_id]) {
        emailMap[email.customer_id] = []
      }
      emailMap[email.customer_id].push({
        id: email.id,
        email: email.email,
        remark: email.remark,
        type: email.type
      })
    }


    const data = customers.map(customer => ({
      ...customer,
      attachments: attachmentMap[customer.id] || [],
      emails: emailMap[customer.id] || []
    }))


    const [countResult] = await connection.execute(
      `SELECT COUNT(*) as totalCount FROM customers WHERE ${whereSQL};`,
      params
    )

    return {
      data,
      totalCount: countResult[0].totalCount,
      page,
      pageSize
    }
  }


  async attalist(cusAttachmentsInfo) {
    const { page, pageSize, short_name, payment_status, start_date, end_date, role_name, user_id, sort_prop, sort_order } = cusAttachmentsInfo;



    let sql = `
      SELECT
        ca.id AS attachment_id,
        ca.remark,
        ca.amount,
        ca.period,
        ca.filename,
        ca.destination,
        ca.mail_status,
        ca.createAt,
        ca.amount_received,
        ca.payment_status,
        ca.confirmed_date,
        ca.receivable_date,
        ca.created_by,
        u.name AS creator_name,
        c.id AS customer_id,
        c.full_name,
        c.short_name,
        c.company_address,
        ie.name AS invoice_entity_name,
        ie.company_title AS invoice_entity_company_title,
        ie.sender_mail AS invoice_entity_sender_mail
      FROM customer_attachments AS ca
      LEFT JOIN customers AS c ON ca.customer_id = c.id
      LEFT JOIN cms_user AS u ON ca.created_by = u.id
      LEFT JOIN invoice_entity AS ie ON ca.invoice_entity_id = ie.id
    `;

    let countSql = `
      SELECT COUNT(*) AS total
      FROM customer_attachments AS ca
      LEFT JOIN customers AS c ON ca.customer_id = c.id
    `;

    const params = [];
    const countParams = [];


    const privilegedRoles = ['管理员', '技术员', '财务']; // 特权角色，可查看全部附件
    let whereClauses = []; // 保存 WHERE 条件

    if (privilegedRoles.includes(role_name)) {

    } else if (role_name && user_id) {

      // 自己创建的 OR 被授权客户下的全部附件（customer_attachment_grants 一条记录 = 授权该用户看该客户全部附件）
      whereClauses.push('(ca.created_by = ? OR ca.customer_id IN (SELECT customer_id FROM customer_attachment_grants WHERE user_id = ?))');
      params.push(user_id, user_id);
      countParams.push(user_id, user_id);
    } else {

      whereClauses.push('1 = 0'); // 永远不成立
    }


    if (short_name && short_name.trim() !== '') {
      whereClauses.push('c.short_name LIKE ?');
      params.push(`%${short_name}%`);
      countParams.push(`%${short_name}%`);
    }


    if (payment_status && payment_status.trim() !== '') {
      whereClauses.push('ca.payment_status = ?');
      params.push(payment_status);
      countParams.push(payment_status);
    }


    // 按周期起始日期范围筛选（period 是英文可读字符串，如 "From March 11th to 12th 2026"。
    // 注意：REGEXP_REPLACE / REGEXP_SUBSTR 仅 MySQL 8.0+ 支持，线上 5.7 会报
    // "FUNCTION xxx.REGEXP_REPLACE does not exist"。这里只用 5.7 兼容的函数：
    // SUBSTRING_INDEX 截取起始段、CAST 提取日的数字(自动忽略 st/nd/rd/th 后缀)、
    // IF + RIGHT 补上年份，再 STR_TO_DATE 解析。REGEXP 操作符 5.7 仍可用。
    const startSegExpr = `REPLACE(SUBSTRING_INDEX(ca.period, ' to ', 1), 'From ', '')`;
    const periodStartDateExpr = `
      STR_TO_DATE(
        CONCAT(
          SUBSTRING_INDEX(${startSegExpr}, ' ', 1),
          ' ',
          CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(${startSegExpr}, ' ', 2), ' ', -1) AS SIGNED),
          ' ',
          IF(
            ${startSegExpr} REGEXP '[0-9]{4}',
            RIGHT(TRIM(${startSegExpr}), 4),
            RIGHT(TRIM(ca.period), 4)
          )
        ),
        '%M %d %Y'
      )
    `;

    if (start_date && String(start_date).trim() !== '') {
      whereClauses.push(`ca.period IS NOT NULL AND ca.period != '' AND ${periodStartDateExpr} >= ?`);
      params.push(String(start_date).trim());
      countParams.push(String(start_date).trim());
    }
    if (end_date && String(end_date).trim() !== '') {
      whereClauses.push(`ca.period IS NOT NULL AND ca.period != '' AND ${periodStartDateExpr} <= ?`);
      params.push(String(end_date).trim());
      countParams.push(String(end_date).trim());
    }


    if (whereClauses.length > 0) {
      const whereSql = ' WHERE ' + whereClauses.join(' AND ');
      sql += whereSql;
      countSql += whereSql;
    }



    const allowedSortProps = ['id', 'amount', 'createAt', 'period', 'confirmed_date', 'receivable_date', 'amount_received', 'amount_diff', 'mail_status'];
    const allowedSortOrders = ['asc', 'desc', 'ASC', 'DESC'];


    if (sort_prop && sort_prop !== '' && sort_order && sort_order !== '' && allowedSortProps.includes(sort_prop)) {
      const validSortOrder = allowedSortOrders.includes(sort_order) ? sort_order.toUpperCase() : 'DESC';

      if (sort_prop === 'amount') {
        sql += ` ORDER BY ca.amount ${validSortOrder}`;
      } else if (sort_prop === 'amount_received') {
        sql += ` ORDER BY ca.amount_received ${validSortOrder}`;
      } else if (sort_prop === 'amount_diff') {

        sql += ` ORDER BY (ca.amount_received - ca.amount) ${validSortOrder}`;
      } else if (sort_prop === 'mail_status') {



        sql += ` ORDER BY CASE WHEN ca.mail_status = 'sent' THEN 1 ELSE 0 END ${validSortOrder}, ca.id DESC`;
      } else {
        sql += ` ORDER BY ca.${sort_prop} ${validSortOrder}`;
      }
    } else {

      sql += ` ORDER BY ca.createAt DESC`;
    }


    if (page && pageSize) {
      const limit = Number(pageSize);
      const offset = (Number(page) - 1) * limit;
      sql += ` LIMIT ? OFFSET ?`;
      params.push(String(limit), String(offset));
    }

    try {

      const [rows] = await connection.execute(sql, params);
      const [countRows] = await connection.execute(countSql, countParams);

      if (rows.length === 0) {
        return { rows: [], total: 0 };
      }


      const customerIds = [...new Set(rows.map(r => r.customer_id))];


      const emailSql = `
        SELECT id, customer_id, email, type
        FROM customer_emails
        WHERE customer_id IN (${customerIds.map(() => "?").join(",")})
      `;
      const [emailRows] = await connection.execute(emailSql, customerIds);


      const emailMap = {}
      emailRows.forEach(e => {
        if (!emailMap[e.customer_id]) emailMap[e.customer_id] = [];
        emailMap[e.customer_id].push({
          id: e.id,
          email: e.email,
          type: e.type
        })
      })


      // 对账单附件（收款管理上传，随行数据带出）
      const attachmentIds = rows.map(r => r.attachment_id)
      const statementSql = `
        SELECT id, customer_attachment_id, filename, mimetype, size, destination, thumbnail, createAt
        FROM customer_statements
        WHERE customer_attachment_id IN (${attachmentIds.map(() => '?').join(',')})
      `
      const [statementRows] = await connection.execute(statementSql, attachmentIds)
      const statementMap = {}
      for (const sta of statementRows) {
        const key = sta.customer_attachment_id
        if (!statementMap[key]) statementMap[key] = []
        const { customer_attachment_id, ...rest } = sta
        statementMap[key].push(rest)
      }


      // 收款水单附件（收款管理上传，随行数据带出）
      const voucherSql = `
        SELECT id, customer_attachment_id, filename, mimetype, size, destination, thumbnail, createAt
        FROM customer_vouchers
        WHERE customer_attachment_id IN (${attachmentIds.map(() => '?').join(',')})
      `
      const [voucherRows] = await connection.execute(voucherSql, attachmentIds)
      const voucherMap = {}
      for (const vou of voucherRows) {
        const key = vou.customer_attachment_id
        if (!voucherMap[key]) voucherMap[key] = []
        const { customer_attachment_id, ...rest } = vou
        voucherMap[key].push(rest)
      }


      const formatted = rows.map(item => {
        return {
          id: item.attachment_id,
          remark: item.remark,
          amount: item.amount,
          period: item.period,
          filename: item.filename,
          destination: item.destination,
          mail_status: item.mail_status,
          createAt: item.createAt,
          amount_received: item.amount_received,
          payment_status: item.payment_status,
          confirmed_date: item.confirmed_date,
          receivable_date: item.receivable_date,
          creator_name: item.creator_name || '-',
          invoice_entity_name: item.invoice_entity_name || '-',
          invoice_entity_company_title: item.invoice_entity_company_title || '',
          invoice_entity_sender_mail: item.invoice_entity_sender_mail || '',
          statements: statementMap[item.attachment_id] || [],
          vouchers: voucherMap[item.attachment_id] || [],

          customer: {
            id: item.customer_id,
            full_name: item.full_name,
            short_name: item.short_name,
            company_address: item.company_address,
            emails: emailMap[item.customer_id] || []  // 邮件在这里
          }
        }
      });

      return {
        rows: formatted,
        total: countRows[0].total
      }

    } catch (error) {
      console.log('[attalist] 查询出错:', error)
      return {
        rows: [],
        total: 0
      }
    }
  }


  async customerList({ short_name } = {}) {
    let sql = 'SELECT * FROM customers'
    const params = []

    if (short_name) {
      sql += ' WHERE short_name LIKE ?'
      params.push(`%${short_name}%`)
    }

    const [rows] = await connection.execute(sql, params)
    return rows
  }

  // 独立接口：更新备注（双击编辑用，与通用 update 分离）
  // 注意：实际表名是 customer_attachments（cus_attachments 只是路由前缀）
  async updateRemark(id, remark) {
    const statement = `
      UPDATE customer_attachments
      SET remark = ?
      WHERE id = ?;
    `
    await connection.execute(statement, [remark, id])
  }
}

module.exports = new CusAttachmentsService()
