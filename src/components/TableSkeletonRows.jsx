export default function TableSkeletonRows({ columns, rows = 5 }) {
  const widths = [35, 78, 85, 65, 60, 45, 72, 70, 82, 68, 75, 45];
  return Array.from({ length: rows }, (_, row) => (
    <tr className="table-skeleton-row" key={`skeleton-${row}`} aria-hidden="true">
      {Array.from({ length: columns }, (_, column) => (
        <td key={column}>
          <span className="skeleton-block table-skeleton-line" style={{ width: `${widths[column % widths.length]}%` }} />
          {[2, 8].includes(column) && <span className="skeleton-block table-skeleton-line table-skeleton-secondary" />}
        </td>
      ))}
    </tr>
  ));
}
