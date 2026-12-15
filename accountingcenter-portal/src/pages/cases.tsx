import { Link } from "react-router-dom"
import { Download, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { deleteCase, exportCaseJson, useCases } from "@/lib/case-storage"
import { getTool } from "@/registry/tools"

export default function CasesPage() {
  const cases = useCases()
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Quản lý Case</h1>
        <p className="text-sm text-muted-foreground">Các case được lưu trên trình duyệt này, độc lập theo từng tool.</p>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tên case</TableHead>
            <TableHead>Tool</TableHead>
            <TableHead>Cập nhật</TableHead>
            <TableHead className="text-right">Thao tác</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {cases.map((c) => (
            <TableRow key={c.id}>
              <TableCell><Link className="font-medium hover:underline" to={`/tools/${c.toolId}?case=${c.id}`}>{c.name}</Link></TableCell>
              <TableCell>{getTool(c.toolId)?.name ?? c.toolId}</TableCell>
              <TableCell>{new Date(c.updatedAt).toLocaleString("vi-VN")}</TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="icon-sm" aria-label="Export" onClick={() => exportCaseJson(c)}><Download /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Xóa" onClick={() => confirm(`Xóa case "${c.name}"?`) && deleteCase(c.id)}><Trash2 /></Button>
              </TableCell>
            </TableRow>
          ))}
          {!cases.length && (
            <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">Chưa có case nào.</TableCell></TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}
