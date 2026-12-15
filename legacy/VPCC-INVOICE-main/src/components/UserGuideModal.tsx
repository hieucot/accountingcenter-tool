import React, { useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  Box,
  Tabs,
  Tab,
  Stack,
  Chip,
  Paper,
  Divider,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  Alert,
} from '@mui/material';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import DocumentScannerIcon from '@mui/icons-material/DocumentScanner';
import BusinessIcon from '@mui/icons-material/Business';
import CloseIcon from '@mui/icons-material/Close';
import TableViewIcon from '@mui/icons-material/TableView';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import LightbulbIcon from '@mui/icons-material/Lightbulb';
import WarningIcon from '@mui/icons-material/Warning';
import { getFullSampleItems } from '../utils/sampleData';
import { exportInvoicesToExcel } from '../utils/excelExport';

interface UserGuideModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSamplePreview?: () => void;
}

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  open,
  onClose,
  onOpenSamplePreview,
}) => {
  const [activeTab, setActiveTab] = useState(0);

  const handleDownloadSampleExcel = () => {
    exportInvoicesToExcel(getFullSampleItems(), 'Mau_Hoa_Don_MISA_2_Dong_Chuan.xlsx');
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      slotProps={{
        paper: {
          sx: {
            borderRadius: 3,
            maxHeight: '92vh',
            display: 'flex',
            flexDirection: 'column',
          },
        },
      }}
    >
      {/* Dialog Header */}
      <DialogTitle
        sx={{
          p: 2.5,
          bgcolor: '#FFFFFF',
          borderBottom: '1px solid #E2E8F0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1.5,
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: 2,
              bgcolor: '#F0F9FF',
              color: '#0288D1',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MenuBookIcon sx={{ fontSize: 24 }} />
          </Box>
          <Box>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography variant="h6" sx={{ fontWeight: 700, color: '#0F172A', fontSize: '1.1rem' }}>
                Hướng dẫn Sử dụng Hệ thống & Nhập khẩu Hóa đơn MISA
              </Typography>
              <Chip
                size="small"
                label="MISA meInvoice 2 dòng"
                sx={{ bgcolor: '#DCFCE7', color: '#15803D', fontWeight: 700, fontSize: '0.72rem', height: 22 }}
              />
            </Stack>
            <Typography variant="caption" sx={{ color: '#64748B' }}>
              Tài liệu hướng dẫn thao tác từ bước bóc tách hợp đồng bằng AI đến khi kết xuất và đẩy vào phần mềm MISA
            </Typography>
          </Box>
        </Stack>

        <Button
          size="small"
          onClick={onClose}
          startIcon={<CloseIcon />}
          sx={{ textTransform: 'none', color: '#64748B', fontWeight: 600 }}
        >
          Đóng
        </Button>
      </DialogTitle>

      {/* Navigation Tabs */}
      <Box sx={{ borderBottom: '1px solid #E2E8F0', bgcolor: '#F8FAFC', px: 2.5 }}>
        <Tabs
          value={activeTab}
          onChange={(_, val) => setActiveTab(val)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            minHeight: 48,
            '& .MuiTab-root': {
              textTransform: 'none',
              fontWeight: 600,
              fontSize: '0.86rem',
              py: 1.5,
              minHeight: 48,
              color: '#475569',
              '&.Mui-selected': { color: '#0288D1' },
            },
          }}
        >
          <Tab icon={<AutoAwesomeIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="1. Quy trình tổng quan 4 bước" />
          <Tab icon={<FileDownloadIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="2. Kết xuất & Import vào MISA" />
          <Tab icon={<DocumentScannerIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="3. Bóc tách AI & Soi chiếu Lens" />
          <Tab icon={<BusinessIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="4. Hóa đơn Doanh nghiệp & Quản lý hàng đợi" />
        </Tabs>
      </Box>

      {/* Dialog Body Content */}
      <DialogContent sx={{ p: { xs: 2, md: 3 }, bgcolor: '#F8FAFC', overflowY: 'auto', flex: 1 }}>
        {/* ==================== TAB 0: QUY TRÌNH TỔNG QUAN ==================== */}
        {activeTab === 0 && (
          <Stack spacing={3}>
            <Alert severity="info" icon={<LightbulbIcon />} sx={{ bgcolor: '#F0F9FF', color: '#0369A1', borderColor: '#BAE6FD' }}>
              Hệ thống được thiết kế đặc thù cho các Văn phòng công chứng nhằm số hóa quy trình lập hóa đơn điện tử: từ ảnh hợp đồng hoặc CCCD, AI tự động trích xuất thông tin khách hàng, ghép thành 2 dòng dịch vụ chuẩn cấu trúc MISA và xuất ra tệp Excel để nhập thẳng vào phần mềm hóa đơn.
            </Alert>

            <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0F172A' }}>
              4 Bước Thực Hiện Tinh Gọn:
            </Typography>

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
              {/* Step 1 */}
              <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#FFFFFF', borderColor: '#E2E8F0' }}>
                <Stack direction="row" spacing={1.5} sx={{ mb: 1, alignItems: 'center' }}>
                  <Box sx={{ width: 28, height: 28, borderRadius: '50%', bgcolor: '#0288D1', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem' }}>
                    1
                  </Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
                    Dán ảnh hợp đồng hoặc CCCD
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem', lineHeight: 1.6 }}>
                  Bạn có thể bấm <strong>Ctrl + V</strong> (Cmd + V) tại bất kỳ vị trí nào trên màn hình để dán ảnh vừa chụp hoặc kéo thả tệp hình ảnh vào khung dán ảnh bên trái.
                </Typography>
              </Paper>

              {/* Step 2 */}
              <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#FFFFFF', borderColor: '#E2E8F0' }}>
                <Stack direction="row" spacing={1.5} sx={{ mb: 1, alignItems: 'center' }}>
                  <Box sx={{ width: 28, height: 28, borderRadius: '50%', bgcolor: '#0288D1', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem' }}>
                    2
                  </Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
                    AI bóc tách & Soi chiếu dữ liệu
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem', lineHeight: 1.6 }}>
                  Trí tuệ nhân tạo Gemini Vision tự động nhận diện: Họ tên bên mua/người được ủy quyền, số CCCD 12 số, địa chỉ và sinh ra nội dung công chứng theo đúng quy định pháp luật.
                </Typography>
              </Paper>

              {/* Step 3 */}
              <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#FFFFFF', borderColor: '#E2E8F0' }}>
                <Stack direction="row" spacing={1.5} sx={{ mb: 1, alignItems: 'center' }}>
                  <Box sx={{ width: 28, height: 28, borderRadius: '50%', bgcolor: '#0288D1', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem' }}>
                    3
                  </Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
                    Nhập Phí & Đẩy vào hàng đợi
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem', lineHeight: 1.6 }}>
                  Kiểm tra số tiền <strong>Phí công chứng</strong> và <strong>Thù lao</strong> (mặc định 200,000 đ), sau đó bấm <strong>"Đẩy vào hàng đợi hóa đơn MISA"</strong> để lưu vào danh sách chờ xuất.
                </Typography>
              </Paper>

              {/* Step 4 */}
              <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#FFFFFF', borderColor: '#E2E8F0' }}>
                <Stack direction="row" spacing={1.5} sx={{ mb: 1, alignItems: 'center' }}>
                  <Box sx={{ width: 28, height: 28, borderRadius: '50%', bgcolor: '#16A34A', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.85rem' }}>
                    4
                  </Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#15803D' }}>
                    Xuất file Excel & Nhập vào MISA
                  </Typography>
                </Stack>
                <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem', lineHeight: 1.6 }}>
                  Bấm <strong>"Xuất File Excel MISA"</strong>. File Excel tải về sẽ chứa đúng cấu trúc 2 dòng/hóa đơn, tương thích 100% chức năng Nhập khẩu của phần mềm MISA meInvoice.
                </Typography>
              </Paper>
            </Box>

            <Box sx={{ p: 2, bgcolor: '#FFFFFF', borderRadius: 2, border: '1px solid #E2E8F0' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A', mb: 1 }}>
                🎯 Bạn muốn trải nghiệm nhanh dữ liệu mẫu?
              </Typography>
              <Typography variant="body2" sx={{ color: '#475569', mb: 2, fontSize: '0.85rem' }}>
                Bấm nút bên dưới để tải tệp Excel mẫu gồm 5 bộ hồ sơ công chứng thực tế (Hợp đồng chuyển nhượng, Tặng cho, Ủy quyền, Phân chia di sản, Khách hàng Công ty) để thử nghiệm import ngay trên MISA:
              </Typography>
              <Stack direction="row" spacing={1.5} sx={{ flexWrap: 'wrap' }}>
                <Button
                  variant="contained"
                  size="small"
                  onClick={handleDownloadSampleExcel}
                  startIcon={<FileDownloadIcon />}
                  sx={{ bgcolor: '#16A34A', textTransform: 'none', fontWeight: 600, '&:hover': { bgcolor: '#15803D' } }}
                >
                  Tải file Excel mẫu 2 dòng chuẩn MISA
                </Button>
                {onOpenSamplePreview && (
                  <Button
                    variant="outlined"
                    size="small"
                    onClick={onOpenSamplePreview}
                    startIcon={<TableViewIcon />}
                    sx={{ textTransform: 'none', fontWeight: 600, color: '#0288D1', borderColor: '#BAE6FD' }}
                  >
                    Xem trước bảng tính mẫu
                  </Button>
                )}
              </Stack>
            </Box>
          </Stack>
        )}

        {/* ==================== TAB 1: KẾT XUẤT & IMPORT VÀO MISA ==================== */}
        {activeTab === 1 && (
          <Stack spacing={3}>
            <Alert severity="success" icon={<CheckCircleIcon />} sx={{ bgcolor: '#F0FDF4', color: '#166534', borderColor: '#BBF7D0' }}>
              Tệp Excel do hệ thống kết xuất được thiết kế đúng theo <strong>Mẫu hóa đơn nhập từ Excel của MISA meInvoice</strong> (và MISA SME). Mỗi hóa đơn được chia làm <strong>2 dòng</strong> có cùng Số thứ tự (STT).
            </Alert>

            {/* Chi tiết cấu trúc 2 dòng */}
            <Box sx={{ bgcolor: '#FFFFFF', p: 2.5, borderRadius: 2, border: '1px solid #E2E8F0' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0F172A', mb: 1 }}>
                Cấu trúc Quy định 2 Dòng Cho Mỗi Hồ Sơ Hóa Đơn:
              </Typography>
              <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem', mb: 2 }}>
                Khi import vào MISA, phần mềm MISA sẽ tự động gom các dòng có chung <strong>Số thứ tự hóa đơn (Cột A)</strong> thành cùng một hóa đơn điện tử duy nhất:
              </Typography>

              <Table size="small" sx={{ border: '1px solid #E2E8F0', borderRadius: 1.5 }}>
                <TableHead sx={{ bgcolor: '#F1F5F9' }}>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700, fontSize: '0.8rem', width: 90 }}>Dòng</TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: '0.8rem' }}>Tên Hàng hóa / Dịch vụ</TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: '0.8rem' }}>ĐVT & Số lượng</TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: '0.8rem' }}>Đơn giá</TableCell>
                    <TableCell sx={{ fontWeight: 700, fontSize: '0.8rem' }}>Thông tin khách & Thuế GTGT</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                    <TableCell sx={{ fontWeight: 700, color: '#0288D1' }}>Dòng 1</TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#0F172A' }}>
                      Phí công chứng [Tên Hợp đồng] giữa [Bên A] với [Bên B]
                    </TableCell>
                    <TableCell>Bộ | 1</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>Theo mức phí công chứng</TableCell>
                    <TableCell sx={{ color: '#166534', fontSize: '0.82rem' }}>
                      <strong>Đầy đủ:</strong> Ngày, Tên KH Công ty (Cột C), Địa chỉ (Cột D), MST Công ty (Cột E), Người mua hàng (Cột F), CCCD Cá nhân (Cột G riêng), và <strong>Tổng tiền thuế GTGT</strong> của cả 2 dòng
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700, color: '#D97706' }}>Dòng 2</TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#334155' }}>
                      Thù lao
                    </TableCell>
                    <TableCell>Bộ | 1</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>Mức thù lao soạn thảo (VD: 200,000 đ)</TableCell>
                    <TableCell sx={{ color: '#64748B', fontSize: '0.82rem' }}>
                      <em>Để trống</em> các cột thông tin chung & tiền thuế (theo đúng quy chuẩn ghép dòng của MISA)
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </Box>

            {/* Các bước Import vào MISA meInvoice */}
            <Box sx={{ bgcolor: '#FFFFFF', p: 2.5, borderRadius: 2, border: '1px solid #E2E8F0' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0288D1', mb: 2 }}>
                Các Bước Thực Hiện Import Trên MISA meInvoice:
              </Typography>

              <Stack spacing={2}>
                <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
                  <Chip label="Bước 1" size="small" sx={{ bgcolor: '#0288D1', color: '#FFFFFF', fontWeight: 700 }} />
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
                      Xuất file Excel từ hệ thống này
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem' }}>
                      Bấm nút màu xanh <strong>"XUẤT FILE EXCEL MISA"</strong> ở góc phải bảng hàng đợi. Tệp tải về có định dạng <code>.xlsx</code>.
                    </Typography>
                  </Box>
                </Stack>

                <Divider />

                <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
                  <Chip label="Bước 2" size="small" sx={{ bgcolor: '#0288D1', color: '#FFFFFF', fontWeight: 700 }} />
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
                      Mở phần mềm MISA meInvoice (Web hoặc Desktop)
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem' }}>
                      Đăng nhập tài khoản văn phòng công chứng trên trang <a href="https://meinvoice.vn" target="_blank" rel="noreferrer" style={{ color: '#0288D1', fontWeight: 600 }}>meinvoice.vn</a> hoặc phần mềm <strong>MISA SME</strong>.
                    </Typography>
                  </Box>
                </Stack>

                <Divider />

                <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
                  <Chip label="Bước 3" size="small" sx={{ bgcolor: '#0288D1', color: '#FFFFFF', fontWeight: 700 }} />
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
                      Vào chức năng "Nhập từ Excel"
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem' }}>
                      Vào menu <strong>Hóa đơn</strong> &gt; Chọn nút <strong>Thêm mới</strong> (hoặc biểu tượng mũi tên cạnh Thêm mới) &gt; Chọn <strong>"Nhập từ Excel"</strong> (Import).
                    </Typography>
                  </Box>
                </Stack>

                <Divider />

                <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
                  <Chip label="Bước 4" size="small" sx={{ bgcolor: '#0288D1', color: '#FFFFFF', fontWeight: 700 }} />
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0F172A' }}>
                      Chọn file và xác nhận ghép cột
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem' }}>
                      Tải tệp Excel lên. MISA sẽ tự động nhận diện dòng tiêu đề là dòng số 6. Do các tên cột của file kết xuất hoàn toàn trùng khớp 100% với mẫu chuẩn của MISA, các trường dữ liệu sẽ tự động được gán chính xác (Số thứ tự, Ngày, Tên khách hàng, Mã số thuế/CCCD, Địa chỉ, Thuế suất 8%, Đơn giá, Thành tiền...).
                    </Typography>
                  </Box>
                </Stack>

                <Divider />

                <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start' }}>
                  <Chip label="Bước 5" size="small" sx={{ bgcolor: '#16A34A', color: '#FFFFFF', fontWeight: 700 }} />
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#15803D' }}>
                      Kiểm tra hợp lệ & Nhập dữ liệu / Phát hành
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem' }}>
                      Bấm <strong>Tiếp tục</strong> để MISA kiểm tra. MISA sẽ báo toàn bộ số lượng hóa đơn hợp lệ. Bạn bấm <strong>"Thực hiện"</strong> / <strong>"Nhập dữ liệu"</strong> để hoàn tất hoặc chọn <strong>"Lưu và Phát hành hàng loạt"</strong> theo nhu cầu.
                    </Typography>
                  </Box>
                </Stack>
              </Stack>
            </Box>

            {/* Lưu ý quan trọng */}
            <Paper variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#FFFBEB', borderColor: '#FDE68A' }}>
              <Stack direction="row" spacing={1.5}>
                <WarningIcon sx={{ color: '#D97706' }} />
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#92400E' }}>
                    Một số lưu ý quan trọng khi nhập MISA:
                  </Typography>
                  <Typography variant="body2" sx={{ color: '#78350F', fontSize: '0.84rem', mt: 0.5, lineHeight: 1.6 }}>
                    • <strong>Định dạng ngày tháng:</strong> File Excel sinh ngày tháng theo định dạng <code>DD/MM/YYYY</code> (VD: <code>26/10/2026</code>). Hãy đảm bảo máy tính và phần mềm MISA chọn đúng định dạng ngày Việt Nam.<br />
                    • <strong>Khách hàng là Công ty:</strong> Với hóa đơn xuất cho doanh nghiệp, Cột C (Tên khách hàng) sẽ là Tên Công ty, Cột E là Mã số thuế công ty, Cột D là địa chỉ trụ sở, và Cột F là tên người đại diện mua hàng.<br />
                    • <strong>Hóa đơn nhiều người mua:</strong> Trường hợp có vợ chồng hoặc nhiều người đồng sở hữu, bạn có thể bấm vào tên người mua trong mục gợi ý để AI tự động trích lọc chính xác CCCD của người đó.
                  </Typography>
                </Box>
              </Stack>
            </Paper>
          </Stack>
        )}

        {/* ==================== TAB 2: BÓC TÁCH AI & GOOGLE LENS ==================== */}
        {activeTab === 2 && (
          <Stack spacing={3}>
            <Box sx={{ bgcolor: '#FFFFFF', p: 2.5, borderRadius: 2, border: '1px solid #E2E8F0' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0F172A', mb: 1.5 }}>
                1. Phím tắt Paste nhanh hình ảnh (Ctrl + V / Cmd + V):
              </Typography>
              <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem', lineHeight: 1.6 }}>
                Không cần lưu file về máy tính! Khi bạn chụp ảnh màn hình (hoặc bấm nút PrintScreen / Snipping Tool trên Windows hoặc chụp ảnh gửi qua Zalo/Telegram), bạn chỉ cần mở trang web này và bấm <strong>Ctrl + V</strong>. Ảnh sẽ được nạp ngay tức khắc vào khung quét.
              </Typography>
            </Box>

            <Box sx={{ bgcolor: '#FFFFFF', p: 2.5, borderRadius: 2, border: '1px solid #E2E8F0' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0F172A', mb: 1.5 }}>
                2. Chức năng "Soi chiếu văn bản & Nhập liệu song song" (Google Lens):
              </Typography>
              <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem', lineHeight: 1.6, mb: 2 }}>
                Khi bạn bấm nút <strong>"Xem văn bản thuần"</strong> trên khung ảnh, một màn hình làm việc 2 cột mở ra:
              </Typography>
              <Stack spacing={1.5}>
                <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5, bgcolor: '#F8FAFC' }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0288D1', fontSize: '0.85rem' }}>
                    • Cột trái (Văn bản nhận diện):
                  </Typography>
                  <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.83rem' }}>
                    Toàn bộ văn bản chữ trong ảnh được hiển thị rõ ràng. Bạn có thể bôi đen bất kỳ đoạn văn bản nào để sao chép hoặc dùng các chip điền nhanh.
                  </Typography>
                </Paper>
                <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5, bgcolor: '#F8FAFC' }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0288D1', fontSize: '0.85rem' }}>
                    • Cột phải (Form nhập liệu):
                  </Typography>
                  <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.83rem' }}>
                    Cho phép bạn trực tiếp điền và bấm <strong>"Đẩy vào hàng đợi hóa đơn MISA"</strong>. Khi bấm nút này, dữ liệu sẽ được lưu vào hàng đợi và <strong>popup tự động đóng lại</strong> để bạn tiếp tục công việc.
                  </Typography>
                </Paper>
              </Stack>
            </Box>

            <Box sx={{ bgcolor: '#FFFFFF', p: 2.5, borderRadius: 2, border: '1px solid #E2E8F0' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0F172A', mb: 1.5 }}>
                3. Bóc tách AI theo người mua cụ thể:
              </Typography>
              <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem', lineHeight: 1.6 }}>
                Đối với các hợp đồng có nhiều bên tham gia (Ví dụ: Hợp đồng chuyển nhượng giữa vợ chồng bên bán với bên mua gồm nhiều cá nhân), sau khi AI đọc xong, hệ thống sẽ hiển thị danh sách gợi ý tên các bên. Bạn chỉ việc <strong>bấm vào tên người cần xuất hóa đơn</strong>, AI sẽ tự động định vị đúng số CCCD và địa chỉ thường trú của người đó mà bạn không cần phải gõ lại tay.
              </Typography>
            </Box>
          </Stack>
        )}

        {/* ==================== TAB 3: HÓA ĐƠN DOANH NGHIỆP & QUẢN LÝ HÀNG ĐỢI ==================== */}
        {activeTab === 3 && (
          <Stack spacing={3}>
            {/* Khách hàng Doanh nghiệp */}
            <Box sx={{ bgcolor: '#FFFFFF', p: 2.5, borderRadius: 2, border: '1px solid #E2E8F0' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0F172A', mb: 1.5 }}>
                1. Xuất Hóa Đơn Khách Hàng Là Công Ty / Tổ Chức:
              </Typography>
              <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem', lineHeight: 1.6, mb: 1.5 }}>
                Khi khách hàng yêu cầu xuất hóa đơn cho cơ quan, ngân hàng hoặc công ty, bạn bật công tắc <strong>"Khách hàng là Doanh nghiệp / Tổ chức"</strong>:
              </Typography>
              <Stack spacing={1}>
                <Typography variant="body2" sx={{ color: '#334155', fontSize: '0.84rem' }}>
                  • <strong>Tên Công ty / Đơn vị:</strong> Hệ thống tự động in hoa (UPPERCASE) và đưa vào Cột C của file Excel MISA.
                </Typography>
                <Typography variant="body2" sx={{ color: '#334155', fontSize: '0.84rem' }}>
                  • <strong>Mã số thuế:</strong> Nhập mã số thuế 10 số hoặc 13 số của doanh nghiệp (Cột E).
                </Typography>
                <Typography variant="body2" sx={{ color: '#334155', fontSize: '0.84rem' }}>
                  • <strong>Địa chỉ trụ sở:</strong> Địa chỉ đăng ký kinh doanh của công ty (Cột D).
                </Typography>
                <Typography variant="body2" sx={{ color: '#334155', fontSize: '0.84rem' }}>
                  • <strong>Người mua hàng:</strong> Họ tên người đại diện đi công chứng (Cột F).
                </Typography>
              </Stack>
            </Box>

            {/* Quản lý danh sách hàng đợi */}
            <Box sx={{ bgcolor: '#FFFFFF', p: 2.5, borderRadius: 2, border: '1px solid #E2E8F0' }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#0F172A', mb: 1.5 }}>
                2. Quản lý Hàng Đợi & Thao Tác Nhanh:
              </Typography>
              <Stack spacing={1}>
                <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem' }}>
                  • <strong>Chọn lọc từng hồ sơ:</strong> Bạn có thể tích chọn 1 hoặc nhiều hồ sơ để xuất Excel riêng cho từng nhân viên hoặc từng đợt khách hàng.
                </Typography>
                <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem' }}>
                  • <strong>Xem trước 2 dòng:</strong> Bật công tắc <em>"Xem chuẩn 2 dòng MISA"</em> ngay trên bảng để xem trước đúng bố cục 2 dòng sẽ ghi vào Excel.
                </Typography>
                <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem' }}>
                  • <strong>Xóa chọn nhiều:</strong> Khi chọn nhiều hồ sơ, bạn có thể xóa hàng loạt an toàn thông qua hộp thoại xác nhận chuyên biệt.
                </Typography>
                <Typography variant="body2" sx={{ color: '#475569', fontSize: '0.85rem' }}>
                  • <strong>Tự động lưu tạm thời:</strong> Hàng đợi được lưu trữ trong trình duyệt (Local Storage) giúp bạn không bị mất dữ liệu khi lỡ tay tải lại trang.
                </Typography>
              </Stack>
            </Box>
          </Stack>
        )}
      </DialogContent>

      {/* Dialog Footer Actions */}
      <DialogActions
        sx={{
          px: 3,
          py: 2,
          bgcolor: '#FFFFFF',
          borderTop: '1px solid #E2E8F0',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 1.5,
        }}
      >
        <Button
          variant="outlined"
          size="small"
          onClick={handleDownloadSampleExcel}
          startIcon={<FileDownloadIcon />}
          sx={{ textTransform: 'none', fontWeight: 600, color: '#16A34A', borderColor: '#BBF7D0', bgcolor: '#F0FDF4' }}
        >
          Tải file Excel mẫu 2 dòng MISA
        </Button>

        <Stack direction="row" spacing={1.5}>
          {activeTab < 3 && (
            <Button
              variant="text"
              size="small"
              onClick={() => setActiveTab((prev) => prev + 1)}
              endIcon={<ArrowForwardIcon />}
              sx={{ textTransform: 'none', fontWeight: 600, color: '#0288D1' }}
            >
              Xem mục tiếp theo
            </Button>
          )}
          <Button
            variant="contained"
            size="small"
            onClick={onClose}
            sx={{ textTransform: 'none', fontWeight: 600, bgcolor: '#0288D1', boxShadow: 'none' }}
          >
            Đã hiểu, quay lại làm việc
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
};
