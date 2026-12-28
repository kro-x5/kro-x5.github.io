import { Component, input, computed, ChangeDetectionStrategy } from '@angular/core';
import {
  NgApexchartsModule,
  ApexAxisChartSeries,
  ApexChart,
  ApexXAxis,
  ApexYAxis,
  ApexStroke,
  ApexTooltip,
  ApexDataLabels,
  ApexFill,
  ChartType
} from 'ng-apexcharts';

@Component({
  selector: 'app-price-chart',
  standalone: true,
  imports: [NgApexchartsModule],
  changeDetection: ChangeDetectionStrategy.OnPush, // safe & perf
  template: `
    <apx-chart
      [series]="series()"
      [chart]="chart"
      [xaxis]="xaxis"
      [yaxis]="yaxis"
      [stroke]="stroke"
      [tooltip]="tooltip"
      [dataLabels]="dataLabels"
      [fill]="fill"
    ></apx-chart>
  `
})
export class PriceChart {
  // 🔁 Inputs -> signals (Angular 16+)
  closeSeriesData = input<{ x: Date; y: number }[]>([]);
  openSeriesData  = input<{ x: Date; y: number }[]>([]);
  sma10SeriesData  = input<{ x: Date; y: number }[]>([]);
  sma30SeriesData  = input<{ x: Date; y: number }[]>([]);


  // 🧠 Recompute auto quand un input change
  series = computed<ApexAxisChartSeries>(() => ([
    { name: 'Close', data: this.closeSeriesData() ?? [] },
    { name: 'Open',  data: this.openSeriesData()  ?? [] },
    { name: 'Sma10',  data: this.sma10SeriesData()  ?? [] },
    { name: 'Sma30',  data: this.sma30SeriesData()  ?? [] },

  ]));

  chart: ApexChart = {
    type: 'area' as ChartType,
    height: 260,
    animations: {
      enabled: true,
      speed: 350,
      animateGradually: { enabled: true, delay: 150 },
      dynamicAnimation: { enabled: true, speed: 250 }
    }
  };
  xaxis: ApexXAxis = { type: 'datetime', labels: { datetimeUTC: false } };
  yaxis: ApexYAxis = { decimalsInFloat: 2 };
  stroke: ApexStroke = { curve: 'smooth', width: 2 };
  tooltip: ApexTooltip = { x: { format: 'dd/MM HH:mm:ss' } };
  dataLabels: ApexDataLabels = { enabled: false };
  fill: ApexFill = { type: 'gradient', gradient: { opacityFrom: 0.4, opacityTo: 0.1 } };
}