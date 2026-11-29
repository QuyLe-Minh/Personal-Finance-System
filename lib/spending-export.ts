import {SpendingSheet,spendingCategories,spendingExportRows} from './spending';
import {currencyDecimals} from './currencies';

// Loaded on the server only when an XLSX export is requested.
export async function spendingXlsx(sheet:SpendingSheet){
 const {default:ExcelJS}=await import('exceljs');
 const workbook=new ExcelJS.Workbook();
 const worksheet=workbook.addWorksheet(String(sheet.year),{views:[{state:'frozen',xSplit:3,ySplit:2}]});
 worksheet.addRow([`Spending ${sheet.year} · ${sheet.currency}`]);worksheet.mergeCells('A1:P1');
 worksheet.getRow(1).font={bold:true,size:16};worksheet.getRow(1).height=28;
 for(const [i,row] of spendingExportRows(sheet).entries()){
  // Excel stores numbers with 15-digit precision. Preserve larger exact values as text.
  const cells=row.map((v,c)=>i>0&&c>=3&&v!==null&&v.replace(/[.]/g,'').replace(/^0+/,'').length<=15?Number(v):v);
  const added=worksheet.addRow(cells);
  added.alignment={vertical:'top',wrapText:true};
  if(i===0||row[1]==='Subtotal'||row[0]==='Total'){
   added.font={bold:true,color:{argb:'FF24543F'}};
   added.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFEAF2ED'}};
  }
 }
 let rowNumber=3;
 for(const category of spendingCategories){
  for(const row of sheet.rows.filter(r=>r.category===category)){
   row.cellNotes?.forEach((note,month)=>{if(note)worksheet.getCell(rowNumber,month+4).note=note;});
   rowNumber++;
  }
  rowNumber++; // Category subtotal.
 }
 worksheet.columns.forEach((column,i)=>{column.width=i===0?22:i===1?26:i===2?38:16;if(i>=3)column.numFmt='#,##0'+(currencyDecimals(sheet.currency)?'.'+'0'.repeat(currencyDecimals(sheet.currency)):'');});
 worksheet.pageSetup={orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0};
 return new Uint8Array(await workbook.xlsx.writeBuffer());
}
