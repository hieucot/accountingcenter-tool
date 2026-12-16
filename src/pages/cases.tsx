import { Link } from "react-router-dom"
import { Download, Trash2 } from "lucide-react"

import { PageHeader } from "@/components/layout/page-header"
import { SortableHead, useSort, type SortAccessors } from "@/components/shared/data-table"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { deleteCase, exportCaseJson, useCases, type ToolCase } from "@/lib/case-storage"
import { getTool } from "@/registry/tools"

const CASE_SORT: SortAccessors<ToolCase> = {
  name: (c) => c.name,
  tool: (c) => getTool(c.toolId)?.name ?? c.toolId,
  updatedAt: (c) => c.updatedAt,
  createdAt: (c) => c.createdAt,
}

export default function CasesPage() {
  const cases = useCases()
  const { sorted, sort, toggle } = useSort(cases, CASE_SORT)
  const head = { sort, onToggle: toggle }
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <PageHeader
        title="Quản lý Case"
        description="Các case được lưu trên trình duyệt này, độc lập theo từng tool."
      />
      <div className="overflow-hidden rounded-lg border">
        <Table sticky>
          <TableHeader>
            <TableRow>
              <SortableHead label="Tên case" sortKey="name" {...head} />
              <SortableHead label="Tool" sortKey="tool" {...head} />
              <SortableHead label="Cập nhật" sortKey="updatedAt" {...head} />
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((c) => (
              <TableRow key={c.id}>
                <TableCell><Link className="font-medium hover:underline" to={`/tools/${c.toolId}?case=${c.id}`}>{c.name}</Link></TableCell>
                <TableCell>{getTool(c.toolId)?.name ?? c.toolId}</TableCell>
                <TableCell className="text-muted-foreground tabular-nums">{new Date(c.updatedAt).toLocaleString("vi-VN")}</TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="icon-sm" aria-label="Export" onClick={() => exportCaseJson(c)}><Download /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Xóa" onClick={() => confirm(`Xóa case "${c.name}"?`) && deleteCase(c.id)}><Trash2 /></Button>
                </TableCell>
              </TableRow>
            ))}
            {!cases.length && (
              <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Chưa có case nào.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
