"use client"

interface StructuredDataComponentProps {
  data: any
  format: "table" | "json"
}

export function StructuredDataComponent({ data, format }: StructuredDataComponentProps) {
  if (format === "json") {
    return (
      <div className="bg-[#252525] rounded-lg border border-[#333] p-4">
        <pre className="text-sm font-mono text-[#E0E0E0] overflow-x-auto">{JSON.stringify(data, null, 2)}</pre>
      </div>
    )
  }

  // Table format
  if (Array.isArray(data) && data.length > 0) {
    const headers = Object.keys(data[0])

    return (
      <div className="bg-[#252525] rounded-lg border border-[#333] overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#333]">
            <tr>
              {headers.map((header) => (
                <th key={header} className="px-4 py-2 text-left text-[#E0E0E0] font-medium">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, index) => (
              <tr key={index} className="border-t border-[#333]">
                {headers.map((header) => (
                  <td key={header} className="px-4 py-2 text-[#E0E0E0]">
                    {row[header]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  return null
}
