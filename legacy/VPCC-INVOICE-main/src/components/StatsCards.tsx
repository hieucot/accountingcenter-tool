import React from 'react';
import { Box, Card, CardContent, Typography, Grid } from '@mui/material';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import HandymanIcon from '@mui/icons-material/Handyman';
import PercentIcon from '@mui/icons-material/Percent';
import PaymentsIcon from '@mui/icons-material/Payments';
import { InvoiceItem } from '../types';
import { formatVND, calculateVAT } from '../utils/formatters';

interface StatsCardsProps {
  items: InvoiceItem[];
}

export const StatsCards: React.FC<StatsCardsProps> = ({ items }) => {
  const totalCount = items.length;

  // Calculate totals considering lineItems if present
  let totalNotaryFee = 0;
  let totalServiceFee = 0;
  let totalVAT = 0;

  items.forEach((item) => {
    const vatRate = item.vatRate ?? 8;
    if (item.lineItems && item.lineItems.length > 0) {
      item.lineItems.forEach((line) => {
        const amt = line.amount ?? ((line.quantity ?? 1) * (line.unitPrice ?? 0));
        if (line.isServiceFee) {
          totalServiceFee += amt;
        } else {
          totalNotaryFee += amt;
        }
      });
      const invoiceSubtotal = item.lineItems.reduce((s, l) => s + (l.amount ?? ((l.quantity ?? 1) * (l.unitPrice ?? 0))), 0);
      totalVAT += calculateVAT(invoiceSubtotal, vatRate);
    } else {
      const nFee = item.notaryFee || 0;
      const sFee = (item.serviceFeeQty ?? 1) * (item.serviceFee || 0);
      totalNotaryFee += nFee;
      totalServiceFee += sFee;
      totalVAT += calculateVAT(nFee + sFee, vatRate);
    }
  });

  const grandTotal = totalNotaryFee + totalServiceFee + totalVAT;
  const totalExcelRows = items.reduce((sum, item) => sum + (item.lineItems?.length || 2), 0);

  const cards = [
    {
      title: 'Hồ sơ trong hàng đợi',
      value: `${totalCount} hồ sơ`,
      subvalue: `${totalExcelRows} dòng file Excel`,
      icon: <ReceiptLongIcon sx={{ color: '#0F172A', fontSize: 20 }} />,
      bgIcon: '#F1F5F9',
    },
    {
      title: 'Tổng phí công chứng',
      value: formatVND(totalNotaryFee),
      subvalue: 'Phí theo hợp đồng',
      icon: <AccountBalanceWalletIcon sx={{ color: '#0F172A', fontSize: 20 }} />,
      bgIcon: '#F1F5F9',
    },
    {
      title: 'Tổng thù lao soạn thảo',
      value: formatVND(totalServiceFee),
      subvalue: 'Thù lao dịch vụ',
      icon: <HandymanIcon sx={{ color: '#0F172A', fontSize: 20 }} />,
      bgIcon: '#F1F5F9',
    },
    {
      title: 'Tổng thuế GTGT (8%)',
      value: formatVND(totalVAT),
      subvalue: 'Tự động tính thuế GTGT',
      icon: <PercentIcon sx={{ color: '#0F172A', fontSize: 20 }} />,
      bgIcon: '#F1F5F9',
    },
    {
      title: 'Tổng cộng thanh toán',
      value: formatVND(grandTotal),
      subvalue: 'Đã bao gồm thuế GTGT',
      icon: <PaymentsIcon sx={{ color: '#16A34A', fontSize: 20 }} />,
      bgIcon: '#DCFCE7',
      highlight: true,
    },
  ];

  return (
    <Grid container spacing={2}>
      {cards.map((c, i) => (
        <Grid size={{ xs: 12, sm: 6, md: 2.4 }} key={i}>
          <Card
            variant="outlined"
            sx={{
              borderRadius: 2.5,
              borderColor: c.highlight ? '#BBF7D0' : '#E2E8F0',
              bgcolor: c.highlight ? '#F0FDF4' : '#FFFFFF',
              boxShadow: 'none',
              height: '100%',
              transition: 'all 0.15s ease',
              '&:hover': {
                borderColor: c.highlight ? '#86EFAC' : '#CBD5E1',
              },
            }}
          >
            <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 600,
                    color: '#64748B',
                    textTransform: 'uppercase',
                    fontSize: '0.68rem',
                    letterSpacing: '0.03em',
                  }}
                >
                  {c.title}
                </Typography>
                <Box
                  sx={{
                    width: 32,
                    height: 32,
                    borderRadius: 2,
                    bgcolor: c.bgIcon,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {c.icon}
                </Box>
              </Box>
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 800,
                  color: c.highlight ? '#15803D' : '#0F172A',
                  fontSize: { xs: '1rem', md: '1.15rem' },
                  letterSpacing: '-0.02em',
                }}
              >
                {c.value}
              </Typography>
              <Typography variant="caption" sx={{ color: '#64748B', fontSize: '0.72rem', display: 'block', mt: 0.25 }}>
                {c.subvalue}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      ))}
    </Grid>
  );
};
