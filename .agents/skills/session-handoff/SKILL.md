---
name: session-handoff
description: >-
  Use when the user asks to create a handoff file, pause work to continue on
  another machine, or wrap up a long session before switching devices or
  running /compact.
---

# Session Handoff (`HANDOFF.md`)

Create or update `HANDOFF.md` at the repository root so work can resume cleanly on another machine.

## Steps

1. **Inspect current workspace state**:
   - Run `git status -s` and `git branch --show-current` to capture branch and uncommitted changes.
   - Note any environment setup needed on a fresh machine (e.g. `cd accountingcenter-portal; npm ci`).
2. **Write `HANDOFF.md`** at the repository root with these sections:
   - **Mục tiêu & Bối cảnh**: Tóm tắt yêu cầu đang làm và phạm vi.
   - **Đã hoàn thành**: Danh sách thay đổi chính kèm đường dẫn file.
   - **Kết quả kiểm tra gần nhất**: Lệnh đã chạy (`typecheck`, `vitest`, `eslint`, `build`) và kết quả thực tế.
   - **Trạng thái Git & Môi trường**: Branch hiện tại, file đang sửa chưa commit, lưu ý cài đặt trên máy mới.
   - **Việc cần làm tiếp theo**: Các bước cụ thể còn lại (theo thứ tự ưu tiên).
   - **Prompt gợi ý để tiếp tục trên máy mới**: Câu lệnh ngắn gọn để user copy dán vào phiên mới kèm `@HANDOFF.md`.
3. **Remind the user**: Nhắc user commit/push (hoặc đồng bộ) `HANDOFF.md` cùng các thay đổi trước khi tắt máy.
