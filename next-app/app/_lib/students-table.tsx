'use client';

import { planDisplayName } from '../../../src/lib/plans';

/**
 * جدول الطلاب بـTanStack Table: ترتيب، بحث، صفحات، وإجراءات لكل صف.
 * البيانات نفسها بتيجي من كاش TanStack Query في `live.ts`، فمفيش قراءة زيادة.
 */
import { useMemo, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState
} from '@tanstack/react-table';
import { ArrowUpDown, MoreHorizontal, Search, ShieldCheck } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '../../components/ui/dropdown-menu';
import type { Student } from '../../../src/types';

interface Props {
  students: Student[];
  onOpen: (student: Student) => void;
  onEdit: (student: Student) => void;
  onDelete?: (student: Student) => void;
  onToggleAdmin?: (student: Student) => void;
  onSupport?: (student: Student) => void;
  canDelete?: boolean;
}

const dateOf = (value?: string): string => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('ar-EG', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

/**
 * لون الحالة دلالي من توكنز Maia: أخضر = نشط، كهرماني = موقوف، أحمر = منتهي،
 * كحلي = لسه معلّق. اللون هو اللي بيوصّل الحالة، مش الكلمة بس.
 */
const STATUS_TONE: Record<string, string> = {
  Active: 'bg-success/15 text-success border-success/30',
  Expired: 'bg-destructive/10 text-destructive border-destructive/30',
  Suspended: 'bg-warning/20 text-warning-foreground border-warning/40',
  Pending: 'bg-primary/10 text-primary border-primary/25'
};

export function StudentsTable({ students, onOpen, onEdit, onDelete, onToggleAdmin, onSupport, canDelete = false }: Props) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'fullNameAr', desc: false }]);
  const [filter, setFilter] = useState('');

  const columns = useMemo<ColumnDef<Student>[]>(() => {
    return [
      {
        id: 'fullNameAr',
        accessorFn: row => row.fullNameAr || row.fullName,
        header: 'الطالب',
        cell: info => (
          <div className="text-start">
            <div className="text-xs font-bold text-slate-900">{info.row.original.fullNameAr || info.row.original.fullName}</div>
            <div className="text-[11px] text-slate-500" dir="ltr">{info.row.original.email}</div>
          </div>
        )
      },
      {
        id: 'studentId',
        accessorKey: 'studentId',
        header: 'الكود',
        cell: info => <span className="text-[11px] text-slate-600" dir="ltr">{String(info.getValue() ?? '')}</span>
      },
      {
        id: 'academicYearAr',
        accessorFn: row => row.academicYearAr || row.academicYear,
        header: 'السنة',
        cell: info => <span className="text-[11px] text-slate-600">{String(info.getValue() ?? '')}</span>
      },
      {
        id: 'subscriptionPlan',
        accessorKey: 'subscriptionPlan',
        header: 'الباقة',
        cell: info => <span className="text-[11px] font-bold text-brand-blue-dark">{planDisplayName(String(info.getValue() ?? ''), true)}</span>
      },
      {
        id: 'status',
        accessorKey: 'status',
        header: 'الحالة',
        cell: info => {
          const status = String(info.getValue() || '—');
          return (
            <Badge variant="outline" className={'text-[10px] font-bold px-2 ' + (STATUS_TONE[status] || '')}>
              {status}
            </Badge>
          );
        }
      },
      {
        id: 'lastActivity',
        accessorKey: 'lastActivity',
        header: 'آخر ظهور',
        cell: info => <span className="text-[11px] text-slate-600">{dateOf(info.getValue() as string)}</span>
      },
      {
        id: 'devices',
        accessorFn: row => row.registeredDevices?.length ?? 0,
        header: 'أجهزة',
        cell: info => <span className="text-[11px] text-slate-600">{String(info.getValue() ?? 0)}</span>
      },
      {
        id: 'actions',
        header: 'إجراءات',
        enableSorting: false,
        cell: info => {
          const student = info.row.original;
          return (
            <div className="flex items-center gap-1">
              <Button size="sm" onClick={() => onOpen(student)} className="text-[11px] font-bold">
                الملف
              </Button>
              <Button size="sm" variant="outline" onClick={() => onEdit(student)} className="text-[11px] font-bold">
                تعديل
              </Button>
              {(onToggleAdmin || onSupport || (onDelete && canDelete)) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="icon" variant="outline" className="size-9" title="إجراءات تانية">
                      <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {onSupport && (
                      <DropdownMenuItem onClick={() => onSupport(student)}>وضع الدعم</DropdownMenuItem>
                    )}
                    {onToggleAdmin && (
                      <DropdownMenuItem onClick={() => onToggleAdmin(student)}>
                        <ShieldCheck className={'w-4 h-4 ' + (student.isAdmin ? 'text-success' : '')} aria-hidden="true" />
                        {student.isAdmin ? 'إلغاء صلاحية الأدمن' : 'ترقية لأدمن'}
                      </DropdownMenuItem>
                    )}
                    {onDelete && canDelete && (
                      <DropdownMenuItem onClick={() => onDelete(student)} className="text-destructive">
                        حذف الحساب
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          );
        }
      }
    ];
  }, [canDelete, onDelete, onEdit, onOpen, onSupport, onToggleAdmin]);

  const table = useReactTable({
    data: students,
    columns,
    state: { sorting, globalFilter: filter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } }
  });

  return (
    <div className="rounded-2xl border border-line bg-surface-raised overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
        <div className="relative">
          <Search className="absolute end-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
          <Input
            value={filter}
            onChange={event => setFilter(event.target.value)}
            placeholder="دوّر بالاسم أو الإيميل أو الكود"
            className="w-64 h-9 pe-8 text-xs"
          />
        </div>
        <span className="text-[11px] text-slate-500">
          {table.getFilteredRowModel().rows.length} من {students.length} طالب
        </span>
        <select
          value={table.getState().pagination.pageSize}
          onChange={event => table.setPageSize(Number(event.target.value))}
          className="ms-auto rounded-xl border border-line bg-white px-2 py-1.5 text-[11px] font-bold text-slate-700"
        >
          {[10, 25, 50].map(size => (
            <option key={size} value={size}>{size} في الصفحة</option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map(group => (
              <TableRow key={group.id}>
                {group.headers.map(header => (
                  <TableHead key={header.id} className="text-[11px] font-black whitespace-nowrap">
                    {header.column.getCanSort() ? (
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className="inline-flex items-center gap-1 hover:text-slate-800"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <ArrowUpDown className="w-3 h-3 opacity-60" aria-hidden="true" />
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-xs text-muted-foreground">
                  مفيش نتايج مطابقة.
                </TableCell>
              </TableRow>
            )}
            {table.getRowModel().rows.map(row => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map(cell => (
                  <TableCell key={cell.id} className="align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center gap-2 border-t border-line px-3 py-2">
        <Button size="sm" variant="outline" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} className="text-[11px] font-bold">
          السابق
        </Button>
        <span className="text-[11px] text-slate-600">
          صفحة {table.getState().pagination.pageIndex + 1} من {Math.max(table.getPageCount(), 1)}
        </span>
        <Button size="sm" variant="outline" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} className="text-[11px] font-bold">
          التالي
        </Button>
      </div>
    </div>
  );
}
