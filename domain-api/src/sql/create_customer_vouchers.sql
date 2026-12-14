-- 收款管理：收款水单附件表（结构对齐 customer_statements，兼容 MySQL 5.7 / 8.0）
CREATE TABLE IF NOT EXISTS `customer_vouchers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `customer_attachment_id` int NOT NULL COMMENT '收款记录id(customer_attachments.id)',
  `filename` varchar(500) NOT NULL COMMENT '文件名',
  `mimetype` varchar(100) DEFAULT NULL,
  `size` int DEFAULT NULL,
  `destination` varchar(500) DEFAULT NULL COMMENT '存储路径(uploads/customer_vouchers/日期)',
  `thumbnail` varchar(500) DEFAULT NULL COMMENT 'PDF首页缩略图',
  `createAt` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_customer_attachment_id` (`customer_attachment_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci COMMENT='收款管理收款水单附件';
