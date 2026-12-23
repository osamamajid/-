import { Request } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { AuditService } from './audit.service';
import { collectibleContractsWhere, expiringContractsWhere } from '../utils/contractQueries.utils';
import { addDays, startOfOfficeDay } from '../utils/date.utils';
import { isApprovedStatus } from '../utils/contractStatus.utils';

const roundMoney = (value: number) => Math.round(value * 100) / 100;

type InstallmentWithPayments = Prisma.InstallmentGetPayload<{ include: { payments: true } }>;

export const summarizeInstallment = <T extends InstallmentWithPayments>(installment: T) => {
  const paidAmount = roundMoney(
    installment.payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0)
  );
  const remaining = roundMoney(installment.amount - paidAmount);
  let state: 'PAID' | 'OVERDUE' | 'PARTIAL' | 'PENDING' = 'PENDING';
  if (remaining <= 0) state = 'PAID';
  else if (installment.dueDate < startOfOfficeDay()) state = 'OVERDUE';
  else if (paidAmount > 0) state = 'PARTIAL';
  return { ...installment, paidAmount, remaining, state };
};

// كل تغيير على دفعات عقد يقفل صف العقد أولاً، فلا يتداخل تسجيلان في اللحظة نفسها
const lockContract = async (tx: Prisma.TransactionClient, contractId: string) => {
  await tx.$queryRaw`SELECT "id" FROM "contracts" WHERE "id" = ${contractId}::uuid FOR UPDATE`;
  const contract = await tx.contract.findUnique({ where: { id: contractId } });
  if (!contract || contract.deletedAt) throw new Error('العقد غير موجود');
  return contract;
};

const findInstallment = async (id: string) => {
  const installment = await prisma.installment.findUnique({ where: { id } });
  if (!installment) throw new Error('القسط غير موجود');
  return installment;
};

export class PaymentService {
  static async getSchedule(contractId: string) {
    const installments = await prisma.installment.findMany({
      where: { contractId },
      orderBy: { sequence: 'asc' },
      include: {
        payments: {
          orderBy: { createdAt: 'asc' },
          include: { receivedBy: { select: { fullName: true } } },
        },
      },
    });
    return installments.map(summarizeInstallment);
  }

  static async replaceSchedule(
    contractId: string,
    items: { dueDate: string; amount: number }[],
    req?: Request
  ) {
    await prisma.$transaction(async (tx) => {
      const contract = await lockContract(tx, contractId);
      if (contract.status === 'CANCELLED') throw new Error('لا يمكن جدولة دفعات عقد ملغي');

      const paid = await tx.payment.count({ where: { voidedAt: null, installment: { contractId } } });
      if (paid > 0) throw new Error('لا يمكن تغيير الجدول بعد تسجيل دفعات عليه');

      const total = roundMoney(items.reduce((sum, item) => sum + item.amount, 0));
      if (items.length > 0 && total !== roundMoney(contract.totalAmount)) {
        throw new Error(`مجموع الأقساط (${total}) لا يساوي قيمة العقد (${contract.totalAmount})`);
      }

      const sorted = [...items].sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
      await tx.installment.deleteMany({ where: { contractId } });
      await tx.installment.createMany({
        data: sorted.map((item, index) => ({
          contractId,
          sequence: index + 1,
          dueDate: new Date(item.dueDate),
          amount: roundMoney(item.amount),
        })),
      });
    });

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'INSTALLMENTS_SCHEDULE',
      entity: 'Contract',
      entityId: contractId,
      details: { count: items.length, items },
      req,
    });
    return this.getSchedule(contractId);
  }

  static async recordPayment(
    installmentId: string,
    data: { amount: number; paidAt: string; method: string; note?: string | null },
    req?: Request
  ) {
    const { contractId } = await findInstallment(installmentId);
    const amount = roundMoney(data.amount);

    const payment = await prisma.$transaction(async (tx) => {
      const contract = await lockContract(tx, contractId);
      if (!isApprovedStatus(contract.status)) {
        throw new Error('لا تُسجل دفعة إلا على عقد معتمد');
      }
      const installment = await tx.installment.findUnique({
        where: { id: installmentId },
        include: { payments: true },
      });
      if (!installment) throw new Error('القسط غير موجود');

      const { remaining } = summarizeInstallment(installment);
      if (amount > remaining) {
        throw new Error(`المبلغ أكبر من المتبقي على هذا القسط (${remaining})`);
      }
      if (new Date(data.paidAt) > startOfOfficeDay()) {
        throw new Error('تاريخ الدفع لا يمكن أن يكون في المستقبل');
      }

      return tx.payment.create({
        data: {
          installmentId,
          amount,
          paidAt: new Date(data.paidAt),
          method: data.method,
          note: data.note || null,
          receivedById: req?.user?.userId,
        },
      });
    });

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'PAYMENT_RECORD',
      entity: 'Payment',
      entityId: payment.id,
      details: { contractId, installmentId, amount, method: data.method },
      req,
    });
    return this.getSchedule(contractId);
  }

  static async voidPayment(paymentId: string, reason: string, req?: Request) {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { installment: { select: { contractId: true } } },
    });
    if (!payment) throw new Error('الدفعة غير موجودة');

    const { count } = await prisma.payment.updateMany({
      where: { id: paymentId, voidedAt: null },
      data: { voidedAt: new Date(), voidReason: reason },
    });
    if (count === 0) throw new Error('هذه الدفعة ملغاة من قبل');

    await AuditService.log({
      userId: req?.user?.userId,
      action: 'PAYMENT_VOID',
      entity: 'Payment',
      entityId: paymentId,
      details: { contractId: payment.installment.contractId, amount: payment.amount, reason },
      req,
    });
    return this.getSchedule(payment.installment.contractId);
  }

  // كل ما يحتاج متابعة: متأخر، ومستحق قريباً، وعقود تقترب نهايتها
  static async getFollowUp(dueWithinDays = 7, expiringWithinDays = 30) {
    const today = startOfOfficeDay();
    const contractSelect = {
      id: true,
      contractNumber: true,
      endDate: true,
      customer: { select: { fullName: true, phone: true } },
      contractType: { select: { name: true } },
    } as const;

    const [installments, expiring, collected] = await Promise.all([
      prisma.installment.findMany({
        where: { dueDate: { lt: addDays(today, dueWithinDays + 1) }, contract: collectibleContractsWhere },
        orderBy: { dueDate: 'asc' },
        include: { payments: true, contract: { select: contractSelect } },
      }),
      prisma.contract.findMany({
        where: expiringContractsWhere(expiringWithinDays),
        orderBy: { endDate: 'asc' },
        select: contractSelect,
      }),
      prisma.payment.aggregate({
        where: {
          voidedAt: null,
          paidAt: { gte: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)) },
          installment: { contract: { deletedAt: null } },
        },
        _sum: { amount: true },
      }),
    ]);

    const open = installments.map(summarizeInstallment).filter((i) => i.state !== 'PAID');
    const logs = await prisma.reminderLog.findMany({
      where: { targetId: { in: [...open.map((i) => i.id), ...expiring.map((c) => c.id)] } },
      orderBy: { createdAt: 'asc' },
    });
    const lastReminder = new Map(logs.map((log) => [log.targetId, log.createdAt]));
    const withReminder = <T extends { id: string }>(item: T) => ({
      ...item,
      lastReminderAt: lastReminder.get(item.id) ?? null,
    });

    const overdue = open.filter((i) => i.state === 'OVERDUE').map(withReminder);
    const upcoming = open.filter((i) => i.state !== 'OVERDUE').map(withReminder);
    const sum = (list: { remaining: number }[]) => roundMoney(list.reduce((t, i) => t + i.remaining, 0));

    return {
      overdue,
      upcoming,
      expiring: expiring.map(withReminder),
      totals: {
        overdue: sum(overdue),
        upcoming: sum(upcoming),
        collectedThisMonth: roundMoney(collected._sum.amount || 0),
      },
    };
  }
}
