const KoaRouter = require('@koa/router')
const { verifyAuth, attachRole } = require('../middleware/login.middleware')
const { handleCustomerStatementUpload, handleCustomerVoucherUpload } = require('../middleware/file.middleware')
const { create, remove, update, list, attalist, customerList, generateInvoice, sendEmail, updateRemark, uploadStatement, removeStatement, uploadVoucher, removeVoucher } = require('../controller/cus_attachments.controller')


const cusAttachmentsRouter = new KoaRouter({ prefix: '/cus_attachments' })



cusAttachmentsRouter.post('/', verifyAuth, create)

cusAttachmentsRouter.delete('/:cusAttachmentId', verifyAuth, remove)

cusAttachmentsRouter.patch('/:cusAttachmentId', verifyAuth, update)

cusAttachmentsRouter.post('/list', verifyAuth, list) // 客户信息为主
cusAttachmentsRouter.post('/attalist', verifyAuth, attachRole, attalist) // 附件信息为主（attachRole：按真实角色过滤数据）
cusAttachmentsRouter.post('/customers', verifyAuth, customerList) // 所有客户信息

cusAttachmentsRouter.post('/generate', verifyAuth, generateInvoice)

cusAttachmentsRouter.post('/send-email', verifyAuth, sendEmail)

// 独立接口：更新备注（双击单元格编辑）
cusAttachmentsRouter.patch('/remark/:cusAttachmentId', verifyAuth, updateRemark)

// 对账单上传/删除（路径为两段/三段，不会与单段的 /:cusAttachmentId 冲突）
cusAttachmentsRouter.post('/upload/statement/:cusAttachmentId', verifyAuth, handleCustomerStatementUpload, uploadStatement)
cusAttachmentsRouter.delete('/statement/:statementId', verifyAuth, removeStatement)

// 收款水单上传/删除
cusAttachmentsRouter.post('/upload/voucher/:cusAttachmentId', verifyAuth, handleCustomerVoucherUpload, uploadVoucher)
cusAttachmentsRouter.delete('/voucher/:voucherId', verifyAuth, removeVoucher)


module.exports = cusAttachmentsRouter