import React from 'react';
import {
  Box,
  Typography,
  TextField,
  Button,
  Stack,
  Chip,
  InputAdornment,
  MenuItem,
  Switch,
  FormControlLabel,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  IconButton,
  Paper,
  Grid,
  Divider,
} from '@mui/material';
import Tooltip from '@mui/material/Tooltip';
import SendIcon from '@mui/icons-material/Send';
import PersonIcon from '@mui/icons-material/Person';
import BadgeIcon from '@mui/icons-material/Badge';
import HomeIcon from '@mui/icons-material/Home';
import DescriptionIcon from '@mui/icons-material/Description';
import PercentIcon from '@mui/icons-material/Percent';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircle';
import SearchIcon from '@mui/icons-material/Search';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import TableRowsIcon from '@mui/icons-material/TableRows';
import BusinessIcon from '@mui/icons-material/Business';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import PeopleAltIcon from '@mui/icons-material/PeopleAlt';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { InvoiceLineItem } from '../types';
import { formatVND, formatNumber, standardizeContractDesc, cleanPersonName, cleanAddress } from '../utils/formatters';

interface DossierFormProps {
  name: string;
  setName: (v: string) => void;
  cccd: string;
  setCccd: (v: string) => void;
  address: string;
  setAddress: (v: string) => void;
  contractTypeDesc: string;
  setContractTypeDesc: (v: string) => void;
  notaryFee: number;
  setNotaryFee: (v: number) => void;
  serviceFee: number;
  setServiceFee: (v: number) => void;
  serviceFeeQty?: number;
  setServiceFeeQty?: (v: number) => void;
  vatRate: number;
  setVatRate: (v: number) => void;
  notes?: string;
  setNotes?: (v: string) => void;
  onAddDossier: () => void;
  hasExtractedData: boolean;
  isCompany: boolean;
  setIsCompany: (v: boolean) => void;
  companyName: string;
  setCompanyName: (v: string) => void;
  companyTaxCode: string;
  setCompanyTaxCode: (v: string) => void;
  companyAddress: string;
  setCompanyAddress: (v: string) => void;
  hasImage?: boolean;
  isProcessing?: boolean;
  onReExtractByName?: (targetName: string) => void;
  lineItems?: InvoiceLineItem[];
  setLineItems?: (items: InvoiceLineItem[]) => void;
  candidateParties?: Array<{ name: string; cccd?: string; address?: string; role?: string }>;
  onSelectCandidate?: (candidate: { name: string; cccd?: string; address?: string; role?: string }) => void;
}

const NOTARY_FEE_PRESETS = [50000, 100000, 200000, 350000, 500000, 800000, 1000000, 1500000];

export const DossierForm: React.FC<DossierFormProps> = ({
  name, setName, cccd, setCccd, address, setAddress, contractTypeDesc, setContractTypeDesc,
  notaryFee, setNotaryFee, serviceFee, setServiceFee, serviceFeeQty = 1, setServiceFeeQty,
  vatRate, setVatRate, onAddDossier, hasExtractedData, isCompany, setIsCompany,
  companyName, setCompanyName, companyTaxCode, setCompanyTaxCode, companyAddress, setCompanyAddress,
  hasImage, isProcessing, onReExtractByName, lineItems = [], setLineItems, candidateParties = [],
  onSelectCandidate,
}) => {

  const hasMultiLines = Boolean(lineItems && lineItems.length > 0);

  // Subtotal calculation
  const subTotal = hasMultiLines
    ? lineItems.reduce((sum, item) => sum + (Number(item.amount) || (Number(item.quantity) || 1) * (Number(item.unitPrice) || 0)), 0)
    : (Number(notaryFee) || 0) + (Number(serviceFee) || 0) * (Number(serviceFeeQty) || 1);

  const vatAmount = Math.round((subTotal * (Number(vatRate) || 8)) / 100);
  const grandTotal = subTotal + vatAmount;

  // Handlers for lineItems
  const handleAddLineItem = () => {
    if (!setLineItems) return;
    const newItem: InvoiceLineItem = {
      id: `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      description: contractTypeDesc || 'Phí công chứng dịch vụ',
      unit: 'Bộ',
      quantity: 1,
      unitPrice: 50000,
      amount: 50000,
    };
    setLineItems([...lineItems, newItem]);
  };

  const handleUpdateLineItem = (index: number, field: keyof InvoiceLineItem, value: any) => {
    if (!setLineItems) return;
    const updated = [...lineItems];
    const item = { ...updated[index], [field]: value };
    
    if (field === 'quantity' || field === 'unitPrice') {
      const q = Number(field === 'quantity' ? value : item.quantity) || 0;
      const p = Number(field === 'unitPrice' ? value : item.unitPrice) || 0;
      item.amount = q * p;
    }
    
    updated[index] = item;
    setLineItems(updated);
  };

  const handleDeleteLineItem = (index: number) => {
    if (!setLineItems) return;
    const updated = lineItems.filter((_, i) => i !== index);
    setLineItems(updated);
  };

  const handleDuplicateLineItem = (index: number) => {
    if (!setLineItems) return;
    const itemToClone = lineItems[index];
    const cloned: InvoiceLineItem = {
      ...itemToClone,
      id: `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    };
    const updated = [...lineItems];
    updated.splice(index + 1, 0, cloned);
    setLineItems(updated);
  };

  const handleAddServiceFeeLine = () => {
    if (!setLineItems) return;
    const newItem: InvoiceLineItem = {
      id: `line-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      description: 'Thù lao',
      unit: 'Bộ',
      quantity: 1,
      unitPrice: serviceFee || 200000,
      amount: serviceFee || 200000,
      isServiceFee: true,
    };
    setLineItems([...lineItems, newItem]);
  };

  const handleSwitchToMultiLines = () => {
    if (!setLineItems) return;
    const initialLines: InvoiceLineItem[] = [
      {
        id: `line-1`,
        description: contractTypeDesc || 'Phí công chứng Hợp đồng',
        unit: 'Bộ',
        quantity: 1,
        unitPrice: notaryFee || 50000,
        amount: notaryFee || 50000,
      },
      {
        id: `line-2`,
        description: 'Thù lao',
        unit: 'Bộ',
        quantity: serviceFeeQty || 1,
        unitPrice: serviceFee || 200000,
        amount: (serviceFeeQty || 1) * (serviceFee || 200000),
        isServiceFee: true,
      },
    ];
    setLineItems(initialLines);
  };

  return (
    <Box
      sx={{
        bgcolor: '#FFFFFF',
        p: { xs: 2.5, md: 3 },
        borderRadius: 2.5,
        border: '1px solid #E2E8F0',
        boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        display: 'flex',
        flexDirection: 'column',
        gap: 2.5,
      }}
    >
      {/* HEADER SECTION: Title & Options */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Box
            sx={{
              width: 34,
              height: 34,
              borderRadius: 2,
              bgcolor: '#0F172A',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <DescriptionIcon sx={{ fontSize: 18 }} />
          </Box>
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0F172A', fontSize: '1rem', letterSpacing: '-0.01em' }}>
              Thông Tin Hồ Sơ & Biểu Phí Hóa Đơn
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748B', display: 'block' }}>
              Kiểm tra thông tin trước khi xuất hóa đơn MISA
            </Typography>
          </Box>
        </Box>

        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          {hasExtractedData ? (
            <Chip
              icon={<CheckCircleOutlineIcon sx={{ fontSize: '14px !important', color: '#16A34A' }} />}
              size="small"
              label="Đã bóc tách AI"
              sx={{ height: 26, fontSize: '0.75rem', fontWeight: 600, bgcolor: '#F0FDF4', color: '#16A34A', border: '1px solid #BBF7D0' }}
            />
          ) : (
            <Chip
              size="small"
              label="Chờ dán / tải ảnh"
              sx={{ height: 26, fontSize: '0.75rem', fontWeight: 500, bgcolor: '#F8FAFC', color: '#64748B', border: '1px solid #E2E8F0' }}
            />
          )}

          <FormControlLabel
            control={
              <Switch
                size="small"
                checked={isCompany}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  const checked = e.target.checked;
                  setIsCompany(checked);
                  if (checked) {
                    if (!companyName && name) setCompanyName(name);
                    if (!companyTaxCode && cccd) setCompanyTaxCode(cccd);
                    if (!companyAddress && address) setCompanyAddress(address);
                  } else {
                    if (!name && companyName) setName(companyName);
                    if (!cccd && companyTaxCode) setCccd(companyTaxCode);
                    if (!address && companyAddress) setAddress(companyAddress);
                  }
                }}
              />
            }
            label={
              <Typography variant="body2" sx={{ fontWeight: 600, color: isCompany ? '#0288D1' : '#475569', fontSize: '0.82rem' }}>
                Hóa đơn Công ty
              </Typography>
            }
            sx={{ m: 0, bgcolor: isCompany ? '#EFF6FF' : '#F8FAFC', px: 1.25, py: 0.25, borderRadius: 2, border: '1px solid', borderColor: isCompany ? '#BFDBFE' : '#E2E8F0' }}
          />
        </Stack>
      </Box>

      {/* 1. THÔNG TIN KHÁCH HÀNG / DOANH NGHIỆP */}
      <Stack spacing={2}>
        {isCompany ? (
          /* FORM CHO DOANH NGHIỆP */
          <>
            <Grid container spacing={2}>
              {/* Tên công ty */}
              <Grid size={{ xs: 12, sm: 8 }}>
                <TextField
                  label="Tên Công ty / Tổ chức / Ngân hàng (*)"
                  size="medium"
                  fullWidth
                  required
                  value={companyName}
                  onChange={(e) => {
                    const upper = e.target.value.toUpperCase();
                    setCompanyName(upper);
                    setName(upper);
                  }}
                  placeholder="VD: CÔNG TY TNHH ĐẦU TƯ PHÁT TRIỂN KIM ĐIỀN"
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <BusinessIcon sx={{ color: '#0288D1', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                  }}
                  sx={{
                    '& .MuiOutlinedInput-input': { fontSize: '0.92rem', fontWeight: 700, color: '#0369A1' },
                    '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
                  }}
                />
              </Grid>

              {/* Mã số thuế */}
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  label="Mã số thuế Công ty (*)"
                  size="medium"
                  fullWidth
                  required
                  value={companyTaxCode}
                  onChange={(e) => {
                    const trimmed = e.target.value.trim();
                    setCompanyTaxCode(trimmed);
                    setCccd(trimmed);
                  }}
                  placeholder="VD: 3603772530"
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <BadgeIcon sx={{ color: '#0288D1', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                  }}
                  sx={{
                    '& .MuiOutlinedInput-input': { fontSize: '0.92rem', fontWeight: 700 },
                    '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
                  }}
                />
              </Grid>

              {/* ĐỊA CHỈ TRỤ SỞ CÔNG TY - ĐƯA XUỐNG 1 DÒNG RIÊNG BIỆT (FULL WIDTH) */}
              <Grid size={{ xs: 12 }}>
                <TextField
                  label="Địa chỉ trụ sở Công ty (Xuất hóa đơn Cột D) (*)"
                  size="medium"
                  fullWidth
                  required
                  value={companyAddress}
                  onChange={(e) => {
                    setCompanyAddress(e.target.value);
                    setAddress(e.target.value);
                  }}
                  placeholder="VD: Số 12 Đường 3/2, Phường 12, Quận 10, TP. Hồ Chí Minh"
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <HomeIcon sx={{ color: '#0288D1', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                  }}
                  sx={{
                    '& .MuiOutlinedInput-input': { fontSize: '0.92rem', fontWeight: 500 },
                    '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
                  }}
                />
              </Grid>

              {/* Người đại diện mua hàng */}
              <Grid size={{ xs: 12 }}>
                <TextField
                  label="Người đại diện mua hàng (Tùy chọn - Cột F)"
                  size="medium"
                  fullWidth
                  value={name !== companyName ? name : ''}
                  onChange={(e) => setName(e.target.value.toUpperCase())}
                  placeholder="VD: NGUYỄN VĂN A"
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <PersonIcon sx={{ color: '#64748B', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                  }}
                  sx={{
                    '& .MuiOutlinedInput-input': { fontSize: '0.9rem' },
                    '& .MuiInputLabel-root': { fontSize: '0.88rem' },
                  }}
                />
              </Grid>
            </Grid>
          </>
        ) : (
          /* FORM CHO CÁ NHÂN */
          <>
            {/* BỘ CHỌN NGƯỜI ĐỨNG TÊN XUẤT HÓA ĐƠN */}
            {candidateParties && candidateParties.length > 0 && (
              <Paper
                elevation={0}
                sx={{
                  mb: 2.5,
                  p: 2,
                  bgcolor: '#F0F9FF',
                  borderRadius: 2.5,
                  border: '1.5px solid #BAE6FD',
                  boxShadow: '0 2px 10px rgba(2, 136, 209, 0.06)',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Box
                      sx={{
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        bgcolor: '#0288D1',
                        color: '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <PeopleAltIcon sx={{ fontSize: 17 }} />
                    </Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0369A1', fontSize: '0.88rem' }}>
                      CHỌN NGƯỜI ĐỨNG TÊN XUẤT HÓA ĐƠN ({candidateParties.length} người trong hợp đồng)
                    </Typography>
                  </Box>
                  <Typography variant="caption" sx={{ color: '#0284C7', fontWeight: 600, bgcolor: '#E0F2FE', px: 1.2, py: 0.35, borderRadius: 1.5 }}>
                    💡 Bấm vào người để tự động điền Họ tên, CCCD & Địa chỉ
                  </Typography>
                </Box>

                <Stack direction="row" spacing={1.25} sx={{ flexWrap: 'wrap', gap: 1 }}>
                  {candidateParties.map((p, idx) => {
                    const cleanPName = cleanPersonName(p.name);
                    const cleanPAddr = cleanAddress(p.address || '');
                    const isSelected = !isCompany && name.trim().toUpperCase() === cleanPName.trim().toUpperCase();

                    return (
                      <Paper
                        key={idx}
                        elevation={isSelected ? 2 : 0}
                        onClick={() => {
                          const formattedCandidate = {
                            ...p,
                            name: cleanPName,
                            address: cleanPAddr,
                          };
                          if (onSelectCandidate) {
                            onSelectCandidate(formattedCandidate);
                          } else {
                            setIsCompany(false);
                            setName(cleanPName);
                            if (p.cccd) setCccd(p.cccd.trim());
                            if (cleanPAddr) setAddress(cleanPAddr);
                          }
                        }}
                        sx={{
                          py: 0.85,
                          px: 1.25,
                          borderRadius: 2,
                          cursor: 'pointer',
                          border: isSelected ? '2px solid #0288D1' : '1px solid #BAE6FD',
                          bgcolor: isSelected ? '#FFFFFF' : '#F8FAFC',
                          transition: 'all 0.15s ease-in-out',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1,
                          flex: { xs: '1 1 100%', sm: '0 1 auto' },
                          maxWidth: { xs: '100%', sm: '340px' },
                          '&:hover': {
                            bgcolor: '#FFFFFF',
                            borderColor: '#0288D1',
                            boxShadow: '0 2px 8px rgba(2, 136, 209, 0.15)',
                            transform: 'translateY(-1px)',
                          },
                        }}
                      >
                        {/* Number badge or Checkmark */}
                        <Box
                          sx={{
                            width: 22,
                            height: 22,
                            borderRadius: '50%',
                            bgcolor: isSelected ? '#0288D1' : '#E2E8F0',
                            color: isSelected ? '#FFFFFF' : '#475569',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 800,
                            fontSize: '0.74rem',
                            flexShrink: 0,
                          }}
                        >
                          {isSelected ? <CheckCircleIcon sx={{ fontSize: 16 }} /> : idx + 1}
                        </Box>

                        {/* Person Info */}
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'nowrap' }}>
                            <Typography
                              sx={{
                                fontWeight: isSelected ? 800 : 700,
                                fontSize: '0.82rem',
                                color: isSelected ? '#0288D1' : '#0F172A',
                                lineHeight: 1.2,
                              }}
                              noWrap
                            >
                              {cleanPName}
                            </Typography>
                            {p.role && (
                              <Chip
                                label={p.role}
                                size="small"
                                sx={{
                                  height: 16,
                                  fontSize: '0.62rem',
                                  fontWeight: 600,
                                  bgcolor: isSelected ? '#E0F2FE' : '#F1F5F9',
                                  color: isSelected ? '#0369A1' : '#64748B',
                                  flexShrink: 0,
                                }}
                              />
                            )}
                            {isSelected && (
                              <Chip
                                label="Đang chọn"
                                size="small"
                                color="primary"
                                sx={{
                                  height: 16,
                                  fontSize: '0.62rem',
                                  fontWeight: 700,
                                  bgcolor: '#0288D1',
                                  color: '#FFFFFF',
                                  flexShrink: 0,
                                }}
                              />
                            )}
                          </Box>

                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 0.25, flexWrap: 'nowrap' }}>
                            {p.cccd ? (
                              <Typography
                                variant="caption"
                                sx={{
                                  fontFamily: 'monospace',
                                  fontWeight: 700,
                                  fontSize: '0.74rem',
                                  color: isSelected ? '#0369A1' : '#334155',
                                  bgcolor: isSelected ? '#F0F9FF' : '#FFFFFF',
                                  px: 0.5,
                                  py: 0.05,
                                  borderRadius: 0.75,
                                  border: '1px solid #E2E8F0',
                                  flexShrink: 0,
                                }}
                              >
                                {p.cccd}
                              </Typography>
                            ) : (
                              <Typography variant="caption" sx={{ color: '#94A3B8', fontSize: '0.72rem', flexShrink: 0 }}>
                                Không CCCD
                              </Typography>
                            )}
                            {cleanPAddr && (
                              <Tooltip title={cleanPAddr} arrow>
                                <Typography
                                  variant="caption"
                                  sx={{
                                    color: '#64748B',
                                    fontSize: '0.72rem',
                                    maxWidth: '180px',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  📍 {cleanPAddr}
                                </Typography>
                              </Tooltip>
                            )}
                          </Box>
                        </Box>
                      </Paper>
                    );
                  })}
                </Stack>
              </Paper>
            )}

            <Grid container spacing={2}>
              {/* Họ tên người mua hàng */}
              <Grid size={{ xs: 12, sm: 7.5 }}>
                <TextField
                  label="Họ và tên người mua hàng (Cá nhân - IN HOA) (*)"
                  size="medium"
                  fullWidth
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value.toUpperCase())}
                  placeholder="VD: HUỲNH THỊ KIM XUÂN"
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <PersonIcon sx={{ color: '#64748B', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                      endAdornment: onReExtractByName && hasImage ? (
                        <InputAdornment position="end">
                          <Tooltip title={name.trim() ? `Bấm để AI dò tìm CCCD & địa chỉ theo đúng tên "${name.trim()}"` : 'Nhập họ tên rồi bấm để AI tìm đúng CCCD & địa chỉ'}>
                            <span>
                              <Button
                                size="small"
                                variant="contained"
                                disabled={!name.trim() || isProcessing}
                                onClick={() => onReExtractByName(name.trim())}
                                startIcon={<SearchIcon sx={{ fontSize: '15px !important' }} />}
                                sx={{
                                  textTransform: 'none',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  py: 0.5,
                                  px: 1.25,
                                  borderRadius: 1.5,
                                  bgcolor: '#0F172A',
                                  color: '#FFFFFF',
                                  boxShadow: 'none',
                                  '&:hover': { bgcolor: '#1E293B' },
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {isProcessing ? 'Đang tìm...' : 'Dò theo tên'}
                              </Button>
                            </span>
                          </Tooltip>
                        </InputAdornment>
                      ) : undefined,
                    },
                  }}
                  sx={{
                    '& .MuiOutlinedInput-input': { fontSize: '0.95rem', fontWeight: 700, color: '#0F172A' },
                    '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
                  }}
                />
              </Grid>

              {/* Số CCCD (12 chữ số) */}
              <Grid size={{ xs: 12, sm: 4.5 }}>
                <TextField
                  label="Số CCCD (12 chữ số) (*)"
                  size="medium"
                  fullWidth
                  required
                  value={cccd}
                  onChange={(e) => setCccd(e.target.value)}
                  placeholder="12 chữ số CCCD"
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <BadgeIcon sx={{ color: '#64748B', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                  }}
                  sx={{
                    '& .MuiOutlinedInput-input': { fontSize: '0.95rem', fontWeight: 700, color: '#0F172A' },
                    '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
                  }}
                />
              </Grid>

              {/* ĐỊA CHỈ THƯỜNG TRÚ - ĐƯA XUỐNG 1 DÒNG RIÊNG BIỆT (FULL WIDTH 12) */}
              <Grid size={{ xs: 12 }}>
                <TextField
                  label="Địa chỉ thường trú / Xuất hóa đơn (*)"
                  size="medium"
                  fullWidth
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="VD: Tổ 7, Ấp 1, xã Phước Thái, thành phố Đồng Nai, Việt Nam"
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <HomeIcon sx={{ color: '#64748B', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    },
                  }}
                  sx={{
                    '& .MuiOutlinedInput-input': { fontSize: '0.92rem', fontWeight: 500, color: '#0F172A' },
                    '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
                  }}
                />
              </Grid>
            </Grid>
          </>
        )}

        {/* Tên hàng hóa / dịch vụ công chứng (Dòng 1) */}
        {!hasMultiLines && (
          <TextField
            label="Tên hàng hóa / dịch vụ (Mô tả nội dung công chứng) (*)"
            size="medium"
            fullWidth
            multiline
            rows={2}
            required
            value={contractTypeDesc}
            onChange={(e) => setContractTypeDesc(e.target.value)}
            onBlur={() => setContractTypeDesc(standardizeContractDesc(contractTypeDesc))}
            placeholder="VD: Phí công chứng Hợp đồng chuyển nhượng quyền sử dụng đất..."
            sx={{
              '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
              '& .MuiOutlinedInput-root': { fontSize: '0.9rem', fontWeight: 500, color: '#0F172A', lineHeight: 1.5 },
            }}
          />
        )}
      </Stack>

      {/* DIVIDER NGĂN CÁCH GIỮA THÔNG TIN KHÁCH VÀ BIỂU PHÍ */}
      <Divider sx={{ borderColor: '#E2E8F0' }} />

      {/* 2. BIỂU PHÍ & CHI TIẾT DÒNG HÓA ĐƠN */}
      <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box
              sx={{
                width: 28,
                height: 28,
                borderRadius: 1.5,
                bgcolor: '#F1F5F9',
                color: '#0F172A',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <PercentIcon sx={{ fontSize: 16 }} />
            </Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0F172A', fontSize: '0.92rem' }}>
              Biểu Phí Dịch Vụ (VND)
            </Typography>
          </Box>

          {hasMultiLines ? (
            <Button
              size="small"
              variant="outlined"
              color="error"
              onClick={() => setLineItems && setLineItems([])}
              sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', borderRadius: 1.5 }}
            >
              Chuyển về 2 dòng đơn giản
            </Button>
          ) : (
            <Button
              size="small"
              variant="outlined"
              onClick={handleSwitchToMultiLines}
              startIcon={<TableRowsIcon sx={{ fontSize: 16 }} />}
              sx={{
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '0.78rem',
                color: '#0F172A',
                borderColor: '#CBD5E1',
                bgcolor: '#FAFAFA',
                borderRadius: 1.5,
                '&:hover': { bgcolor: '#F1F5F9', borderColor: '#0F172A' },
              }}
            >
              + Nhập nhiều dòng dịch vụ (Nhiều thửa / Nhiều hợp đồng)
            </Button>
          )}
        </Box>

        {hasMultiLines ? (
          /* DANH SÁCH CÁC DÒNG DỊCH VỤ - THIẾT KẾ CARD RỘNG RÃI, THẤY RÕ 100% CHỮ */
          <Stack spacing={2}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              {lineItems.map((item, idx) => (
                <Box
                  key={item.id || idx}
                  sx={{
                    p: 2,
                    borderRadius: 2.5,
                    bgcolor: item.isServiceFee ? '#FFFDF5' : '#F8FAFC',
                    border: '1.5px solid',
                    borderColor: item.isServiceFee ? '#FDE68A' : '#E2E8F0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 1.5,
                    transition: 'all 0.15s ease',
                    '&:hover': {
                      borderColor: item.isServiceFee ? '#F59E0B' : '#0288D1',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    },
                  }}
                >
                  {/* Hàng tiêu đề của dòng: STT, Phân loại, Thành tiền & Nút thao tác */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      <Box
                        sx={{
                          bgcolor: item.isServiceFee ? '#D97706' : '#0F172A',
                          color: '#FFFFFF',
                          px: 1.2,
                          py: 0.3,
                          borderRadius: 1.5,
                          fontWeight: 800,
                          fontSize: '0.8rem',
                        }}
                      >
                        Dòng #{idx + 1}
                      </Box>
                      <Chip
                        size="small"
                        label={item.isServiceFee ? 'Thù lao dịch vụ' : 'Phí công chứng'}
                        sx={{
                          fontWeight: 700,
                          fontSize: '0.75rem',
                          bgcolor: item.isServiceFee ? '#FEF3C7' : '#E0F2FE',
                          color: item.isServiceFee ? '#92400E' : '#0288D1',
                        }}
                      />
                    </Stack>

                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                      <Typography variant="body2" sx={{ fontWeight: 800, color: '#0F172A', fontSize: '0.92rem' }}>
                        Thành tiền: <span style={{ color: '#0288D1', fontWeight: 800 }}>{formatVND(item.amount || (item.quantity || 1) * (item.unitPrice || 0))}</span>
                      </Typography>

                      <Tooltip title="Nhân bản dòng này (tiện khi thêm nhiều thửa đất cùng loại)">
                        <IconButton
                          size="small"
                          onClick={() => handleDuplicateLineItem(idx)}
                          sx={{
                            color: '#475569',
                            bgcolor: '#FFFFFF',
                            border: '1px solid #CBD5E1',
                            borderRadius: 1.5,
                            p: 0.5,
                            '&:hover': { bgcolor: '#F1F5F9', color: '#0F172A' },
                          }}
                        >
                          <ContentCopyIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>

                      <Tooltip title="Xóa dòng này">
                        <IconButton
                          size="small"
                          onClick={() => handleDeleteLineItem(idx)}
                          color="error"
                          sx={{
                            bgcolor: '#FFFFFF',
                            border: '1px solid #FECACA',
                            borderRadius: 1.5,
                            p: 0.5,
                            '&:hover': { bgcolor: '#FEF2F2' },
                          }}
                        >
                          <DeleteIcon sx={{ fontSize: 16 }} />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Box>

                  {/* Tên hàng hóa dịch vụ: Ô TO, RỘNG 100%, MULTILINE THẤY HẾT TỪNG CHỮ */}
                  <TextField
                    label={`Tên hàng hóa / dịch vụ công chứng (Dòng #${idx + 1}) (*)`}
                    size="medium"
                    fullWidth
                    multiline
                    minRows={2}
                    maxRows={4}
                    value={item.description}
                    onChange={(e) => handleUpdateLineItem(idx, 'description', e.target.value)}
                    placeholder="VD: Phí công chứng Di chúc bà Huỳnh Thị Kim Xuân ông Nguyễn Văn Nguyện (thửa 31 tờ 37 xã Phước Thái, thành phố Đồng Nai)..."
                    sx={{
                      bgcolor: '#FFFFFF',
                      '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
                      '& .MuiOutlinedInput-input': {
                        fontSize: '0.92rem',
                        fontWeight: 600,
                        color: '#0F172A',
                        lineHeight: 1.5,
                      },
                    }}
                  />

                  {/* 3 ô thông số: ĐVT, Số lượng, Đơn giá - RỘNG RÃI, DỄ NHẬP */}
                  <Grid container spacing={1.5} sx={{ alignItems: 'center' }}>
                    <Grid size={{ xs: 4, sm: 3 }}>
                      <TextField
                        label="Đơn vị tính"
                        size="small"
                        fullWidth
                        value={item.unit || 'Bộ'}
                        onChange={(e) => handleUpdateLineItem(idx, 'unit', e.target.value)}
                        sx={{ bgcolor: '#FFFFFF', '& .MuiOutlinedInput-input': { fontSize: '0.9rem', textAlign: 'center', fontWeight: 600 } }}
                      />
                    </Grid>

                    <Grid size={{ xs: 4, sm: 3 }}>
                      <TextField
                        label="Số lượng"
                        type="number"
                        size="small"
                        fullWidth
                        value={item.quantity || 1}
                        onChange={(e) => handleUpdateLineItem(idx, 'quantity', Math.max(1, Number(e.target.value) || 1))}
                        sx={{ bgcolor: '#FFFFFF', '& .MuiOutlinedInput-input': { fontSize: '0.92rem', textAlign: 'center', fontWeight: 700 } }}
                      />
                    </Grid>

                    <Grid size={{ xs: 4, sm: 6 }}>
                      <TextField
                        label="Đơn giá (₫)"
                        size="small"
                        fullWidth
                        value={formatNumber(item.unitPrice)}
                        onChange={(e) => {
                          const val = Number(e.target.value.replace(/\D/g, '')) || 0;
                          handleUpdateLineItem(idx, 'unitPrice', val);
                        }}
                        slotProps={{
                          input: {
                            endAdornment: <InputAdornment position="end"><Typography variant="caption" sx={{ fontWeight: 800, color: '#0F172A' }}>₫</Typography></InputAdornment>,
                          },
                        }}
                        sx={{ bgcolor: '#FFFFFF', '& .MuiOutlinedInput-input': { fontSize: '0.95rem', fontWeight: 700, color: '#0F172A' } }}
                      />
                    </Grid>
                  </Grid>
                </Box>
              ))}
            </Box>

            {/* Các nút hành động thêm dòng & chọn thuế */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, pt: 0.5 }}>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={handleAddLineItem}
                  startIcon={<AddIcon />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    borderRadius: 2,
                    borderColor: '#0288D1',
                    color: '#0288D1',
                    bgcolor: '#F0F9FF',
                    '&:hover': { bgcolor: '#E0F2FE', borderColor: '#0288D1' },
                  }}
                >
                  + Thêm dòng Phí công chứng
                </Button>

                <Button
                  size="small"
                  variant="outlined"
                  onClick={handleAddServiceFeeLine}
                  startIcon={<AddIcon />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    borderRadius: 2,
                    borderColor: '#F59E0B',
                    color: '#D97706',
                    bgcolor: '#FFFDF5',
                    '&:hover': { bgcolor: '#FEF3C7', borderColor: '#D97706' },
                  }}
                >
                  + Thêm dòng Thù lao
                </Button>
              </Stack>

              <TextField
                select
                label="Thuế suất GTGT"
                size="small"
                value={vatRate}
                onChange={(e) => setVatRate(Number(e.target.value))}
                sx={{ width: 150, bgcolor: '#FFFFFF', '& .MuiOutlinedInput-input': { fontSize: '0.88rem', fontWeight: 700 } }}
              >
                <MenuItem value={8}>8% (Mặc định)</MenuItem>
                <MenuItem value={10}>10%</MenuItem>
                <MenuItem value={0}>0% / KCT</MenuItem>
              </TextField>
            </Box>
          </Stack>
        ) : (
          /* BIỂU PHÍ 2 DÒNG ĐƠN GIẢN - 1 HÀNG NGANG GỌN GÀNG */
          <Stack spacing={1.5}>
            <Grid container spacing={1.5} sx={{ alignItems: 'center' }}>
              {/* Phí công chứng */}
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  label="Phí công chứng (VND) (*)"
                  size="medium"
                  fullWidth
                  value={notaryFee ? formatNumber(notaryFee) : ''}
                  onChange={(e) => {
                    const numeric = Number(e.target.value.replace(/\D/g, ''));
                    setNotaryFee(numeric || 0);
                  }}
                  placeholder="VD: 500.000"
                  slotProps={{
                    input: {
                      endAdornment: <InputAdornment position="end"><Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0F172A' }}>₫</Typography></InputAdornment>,
                    },
                  }}
                  sx={{
                    '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
                    '& .MuiOutlinedInput-root': { fontSize: '1rem', fontWeight: 700, color: '#0F172A' },
                  }}
                />
              </Grid>

              {/* Thù lao soạn thảo */}
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  label="Thù lao soạn thảo (VND) (*)"
                  size="medium"
                  fullWidth
                  value={serviceFee ? formatNumber(serviceFee) : ''}
                  onChange={(e) => {
                    const numeric = Number(e.target.value.replace(/\D/g, ''));
                    setServiceFee(numeric || 0);
                  }}
                  placeholder="VD: 200.000"
                  slotProps={{
                    input: {
                      endAdornment: <InputAdornment position="end"><Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0F172A' }}>₫</Typography></InputAdornment>,
                    },
                  }}
                  sx={{
                    '& .MuiInputLabel-root': { fontSize: '0.88rem', fontWeight: 600 },
                    '& .MuiOutlinedInput-root': { fontSize: '1rem', fontWeight: 700, color: '#0F172A' },
                  }}
                />
              </Grid>

              {/* SL Thù lao */}
              {setServiceFeeQty && (
                <Grid size={{ xs: 6, sm: 2 }}>
                  <TextField
                    label="SL Thù lao"
                    type="number"
                    size="medium"
                    fullWidth
                    value={serviceFeeQty}
                    onChange={(e) => setServiceFeeQty(Math.max(1, Number(e.target.value) || 1))}
                    sx={{
                      '& .MuiInputLabel-root': { fontSize: '0.85rem', fontWeight: 600 },
                      '& .MuiOutlinedInput-root': { fontSize: '0.95rem', fontWeight: 700, color: '#0F172A' },
                    }}
                  />
                </Grid>
              )}

              {/* Thuế suất GTGT */}
              <Grid size={{ xs: 6, sm: 2 }}>
                <TextField
                  select
                  label="Thuế GTGT"
                  size="medium"
                  fullWidth
                  value={vatRate}
                  onChange={(e) => setVatRate(Number(e.target.value))}
                  sx={{
                    '& .MuiInputLabel-root': { fontSize: '0.85rem', fontWeight: 600 },
                    '& .MuiOutlinedInput-root': { fontSize: '0.9rem', fontWeight: 700, color: '#0F172A' },
                  }}
                >
                  <MenuItem value={8}>8%</MenuItem>
                  <MenuItem value={10}>10%</MenuItem>
                  <MenuItem value={0}>0%</MenuItem>
                </TextField>
              </Grid>
            </Grid>

            {/* Quick presets for Notary Fee */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 600, fontSize: '0.75rem' }}>
                Chọn nhanh:
              </Typography>
              {NOTARY_FEE_PRESETS.map((fee) => (
                <Chip
                  key={fee}
                  label={formatVND(fee)}
                  size="small"
                  onClick={() => setNotaryFee(fee)}
                  sx={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    bgcolor: notaryFee === fee ? '#0F172A' : '#F4F4F5',
                    color: notaryFee === fee ? '#FFFFFF' : '#18181B',
                    cursor: 'pointer',
                    borderRadius: 1.5,
                    height: 24,
                    '&:hover': { bgcolor: notaryFee === fee ? '#1E293B' : '#E4E4E7' },
                  }}
                />
              ))}
            </Box>
          </Stack>
        )}

        {/* Live calculation summary */}
        <Box
          sx={{
            mt: 2,
            bgcolor: '#FAFAFA',
            p: 2,
            borderRadius: 2,
            border: '1px solid #E4E4E7',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 1.5,
          }}
        >
          <Box>
            <Typography variant="body2" sx={{ color: '#64748B', fontWeight: 500, fontSize: '0.85rem' }}>
              Cộng tiền hàng: <strong style={{ color: '#0F172A' }}>{formatVND(subTotal)}</strong> • Tiền thuế GTGT ({vatRate}%): <strong style={{ color: '#0F172A' }}>{formatVND(vatAmount)}</strong>
            </Typography>
            <Typography variant="h6" sx={{ fontWeight: 800, color: '#0F172A', fontSize: '1.15rem', mt: 0.25 }}>
              TỔNG CỘNG THANH TOÁN: <span style={{ color: '#0288D1' }}>{formatVND(grandTotal)}</span>
            </Typography>
          </Box>
          <Chip
            label={`${vatRate}% GTGT`}
            size="small"
            sx={{ bgcolor: '#F1F5F9', color: '#0F172A', fontWeight: 700, fontSize: '0.78rem', border: '1px solid #CBD5E1' }}
          />
        </Box>
      </Box>

      {/* SUBMIT BUTTON - SHADCN STYLE EMERALD */}
      <Button
        variant="contained"
        size="large"
        onClick={onAddDossier}
        startIcon={<SendIcon />}
        sx={{
          bgcolor: '#16A34A',
          color: '#FFFFFF',
          fontWeight: 700,
          fontSize: '1rem',
          py: 1.4,
          borderRadius: 2.5,
          textTransform: 'none',
          boxShadow: 'none',
          '&:hover': { bgcolor: '#15803D' },
        }}
      >
        ĐẨY VÀO HÀNG ĐỢI HÓA ĐƠN MISA
      </Button>
    </Box>
  );
};
