import { Component, OnInit, OnDestroy, inject, signal, ChangeDetectorRef  } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { interval, Subscription, switchMap, catchError, of, finalize } from 'rxjs';
import { PriceChart } from '../price-chart/price-chart';
import { NgApexchartsModule } from 'ng-apexcharts';
import { startWith } from 'rxjs';

interface CryptoData {
  symbol: string;
  open: number;
  close: number;
  rsi: number;
  timestamp: string;
  price_change_24h: number;
  volume_24h: number;
  sma10: number;
  sma30: number;
}

interface ApiResponse {
  success: boolean;
  data: CryptoData;
  message?: string;
}

interface HistoryPoint {
  timestamp: string;
  open: number;
  close: number;
  sma10: number | null;
  sma30: number | null;
}

interface HistoryResponse {
  success: boolean;
  data: HistoryPoint[];
  count: number;
  message?: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, NgApexchartsModule, PriceChart],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.scss']
})
export class Dashboard implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);

  selectedSymbol = 'BTCUSDT';
  loading = signal(false);
  error = signal<string | null>(null);
  cryptoData = signal<CryptoData | null>(null);
  isAutoRefresh = signal(true);

  // === Séries pour le graphique ===
  priceHistory = signal<{ x: Date, y: number }[]>([]);
  closeHistory = signal<{ x: Date, y: number }[]>([]);
  openHistory  = signal<{ x: Date, y: number }[]>([]);
  sma10History  = signal<{ x: Date, y: number }[]>([]);
  sma30History  = signal<{ x: Date, y: number }[]>([]);
  
  private refreshSubscription?: Subscription;
  private readonly API_BASE_URL = 'https://cryptoblast-backend-612447310715.europe-west1.run.app/api';
  private isHistoryLoaded = false; // Indicateur pour savoir si l'historique est chargé

  ngOnInit() {
    // 🆕 Charger d'abord l'historique, puis démarrer le mode temps réel
    this.loadInitialData();
  }

  ngOnDestroy() {
    this.stopAutoRefresh();
  }

  /**
   * 🆕 Charge d'abord l'historique de 14 jours, puis passe en mode temps réel
   */
  async loadInitialData() {
    try {
      this.loading.set(true);
      this.error.set(null);

      // 1️⃣ Charger l'historique en premier
      console.log(`🔄 Chargement de l'historique pour ${this.selectedSymbol}...`);
      await this.loadHistoryData();

      // 2️⃣ Charger les données temps réel
      console.log(`📊 Chargement des données temps réel...`);
      this.fetchData();

      // 3️⃣ Démarrer l'auto-refresh si activé
      if (this.isAutoRefresh()) {
        this.startAutoRefresh();
      }

    } catch (error) {
      console.error('❌ Erreur lors du chargement initial:', error);
      this.error.set('Erreur lors du chargement des données');
      this.loading.set(false);
    }
  }

  /**
   * 🆕 Charge l'historique de 14 jours depuis l'API
   */
  private loadHistoryData(): Promise<void> {
    return new Promise((resolve, reject) => {
      // Utilise l'intervalle 4h pour avoir un bon équilibre (84 points sur 14 jours)
      const interval = '4h';
      
      this.http.get<HistoryResponse>(`${this.API_BASE_URL}/crypto/${this.selectedSymbol}/history?interval=${interval}`)
        .pipe(
          catchError(error => {
            console.error('❌ Erreur lors du chargement de l\'historique:', error);
            return of(null);
          })
        )
        .subscribe({
          next: (response) => {
            if (response && response.success && response.data) {
              this.populateHistoryFromData(response.data);
              this.isHistoryLoaded = true;
              console.log(`✅ Historique chargé: ${response.count} points`);
              resolve();
            } else {
              console.warn('⚠️ Pas de données d\'historique, passage au mode temps réel uniquement');
              this.isHistoryLoaded = false;
              resolve(); // On continue même sans historique
            }
          },
          error: (error) => {
            console.error('❌ Erreur subscription historique:', error);
            this.isHistoryLoaded = false;
            resolve(); // On continue même en cas d'erreur
          }
        });
    });
  }

  /**
   * 🆕 Remplit les séries de données avec l'historique récupéré
   */
  private populateHistoryFromData(historyData: HistoryPoint[]) {
    const closePoints: { x: Date, y: number }[] = [];
    const openPoints: { x: Date, y: number }[] = [];
    const sma10Points: { x: Date, y: number }[] = [];
    const sma30Points: { x: Date, y: number }[] = [];

    historyData.forEach(point => {
      const date = new Date(point.timestamp);
      
      closePoints.push({ x: date, y: point.close });
      openPoints.push({ x: date, y: point.open });
      
      if (point.sma10 !== null) {
        sma10Points.push({ x: date, y: point.sma10 });
      }
      
      if (point.sma30 !== null) {
        sma30Points.push({ x: date, y: point.sma30 });
      }
    });

    // ✅ Mettre à jour tous les signaux d'un coup
    this.closeHistory.set(closePoints);
    this.openHistory.set(openPoints);
    this.sma10History.set(sma10Points);
    this.sma30History.set(sma30Points);
    
    console.log(`📈 Séries mises à jour - Close: ${closePoints.length}, Open: ${openPoints.length}, SMA10: ${sma10Points.length}, SMA30: ${sma30Points.length}`);
  }

  fetchData() {
    this.loading.set(true);
    this.error.set(null);

    this.http.get<ApiResponse>(`${this.API_BASE_URL}/crypto/${this.selectedSymbol}`)
      .pipe(
        catchError(error => {
          console.error('Erreur API:', error);
          this.loading.set(false);
          this.error.set('Erreur de connexion à l\'API');
          this.cdr.detectChanges();
          return of(null);
        })
      )
      .subscribe({
        next: (response) => {
          this.loading.set(false);

          if (response && response.success && response.data) {
            // ✅ Ajouter le point temps réel SEULEMENT si on a l'historique
            if (this.isHistoryLoaded) {
              this.addRealtimePoint(response.data.timestamp, response.data.open, response.data.close, response.data.sma10, response.data.sma30);
            } else {
              // 🔄 Mode fallback : juste ajouter des points temps réel
              this.pushPointOHLC(response.data.timestamp, response.data.open, response.data.close, response.data.sma10, response.data.sma30);
            }
            
            this.cryptoData.set(response.data);
            this.error.set(null);
          } else if (response) {
            this.error.set(response.message || 'Erreur lors de la récupération des données');
          }
          this.cdr.detectChanges();
        },
        error: (error) => {
          this.loading.set(false);
          this.error.set('Impossible de se connecter au serveur');
          console.error('Erreur:', error);
          this.cdr.detectChanges();
        }
      });
  }

  /**
   * 🆕 Ajoute un nouveau point temps réel aux séries historiques existantes
   */
  private addRealtimePoint(ts: string, open: number, close: number, sma10: number, sma30: number) {
    const currentTime = new Date(ts);
    
    // Récupérer les séries actuelles
    const closePoints = [...this.closeHistory()];
    const openPoints = [...this.openHistory()];
    const sma10Points = [...this.sma10History()];
    const sma30Points = [...this.sma30History()];

    // Vérifier qu'on n'a pas déjà ce timestamp pour éviter les doublons
    const lastCloseTime = closePoints[closePoints.length - 1]?.x?.getTime();
    if (lastCloseTime !== currentTime.getTime()) {
      // Ajouter les nouveaux points
      closePoints.push({ x: currentTime, y: close });
      openPoints.push({ x: currentTime, y: open });
      
      if (sma10) {
        sma10Points.push({ x: currentTime, y: sma10 });
      }
      
      if (sma30) {
        sma30Points.push({ x: currentTime, y: sma30 });
      }

      // Limiter le nombre de points pour les performances (garde les 500 derniers)
      if (closePoints.length > 500) closePoints.shift();
      if (openPoints.length > 500) openPoints.shift();
      if (sma10Points.length > 500) sma10Points.shift();
      if (sma30Points.length > 500) sma30Points.shift();

      // Mettre à jour les signaux
      this.closeHistory.set(closePoints);
      this.openHistory.set(openPoints);
      this.sma10History.set(sma10Points);
      this.sma30History.set(sma30Points);

      console.log(`📊 Point temps réel ajouté: ${close} à ${currentTime.toISOString()}`);
    }
  }

  onSymbolChange() {
    this.stopAutoRefresh();
    
    // 🔄 Reset des données
    this.isHistoryLoaded = false;
    this.resetChartData();
    
    // 🆕 Recharger avec le nouvel actif
    this.loadInitialData();
  }

  /**
   * 🆕 Reset toutes les séries de données
   */
  private resetChartData() {
    this.priceHistory.set([]);
    this.openHistory.set([]);
    this.closeHistory.set([]);
    this.sma10History.set([]);
    this.sma30History.set([]);
  }

  toggleAutoRefresh() {
    this.isAutoRefresh.set(!this.isAutoRefresh());
    if (this.isAutoRefresh()) {
      this.startAutoRefresh();
    } else {
      this.stopAutoRefresh();
    }
  }

  private startAutoRefresh() {
    this.stopAutoRefresh();

    if (!this.isAutoRefresh()) return;

    this.refreshSubscription = interval(30000)
      .pipe(
        startWith(0),
        switchMap(() => {
          return this.http.get<ApiResponse>(`${this.API_BASE_URL}/crypto/${this.selectedSymbol}`)
            .pipe(
              catchError(err => {
                console.error('Auto-refresh error:', err);
                this.error.set('Erreur lors du rafraîchissement automatique');
                return of(null);
              }),
              finalize(() => this.loading.set(false))
            );
        })
      )
      .subscribe({
        next: (response) => {
          if (response && response.success && response.data) {
            // ✅ Ajouter le point temps réel
            if (this.isHistoryLoaded) {
              this.addRealtimePoint(response.data.timestamp, response.data.open, response.data.close, response.data.sma10, response.data.sma30);
            } else {
              this.pushPointOHLC(response.data.timestamp, response.data.open, response.data.close, response.data.sma10, response.data.sma30);
            }
            
            this.cryptoData.set(response.data);
            this.error.set(null);
          } else if (response && !response.success) {
            this.error.set(response.message || 'Erreur lors du rafraîchissement');
          }
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('Subscription error:', err);
          this.error.set('Erreur de connexion');
          this.cdr.detectChanges();
        }
      });
  }

  /**
   * 🔄 Méthode fallback pour le mode temps réel pur (garde votre logique existante)
   */
  private pushPointOHLC(ts: string, open: number, close: number, sma10: number, sma30: number) {
    const t = new Date(ts);
    const c = [...this.closeHistory(), { x: t, y: close }];
    const o = [...this.openHistory(),  { x: t, y: open  }];
    const s10 = sma10 ? [...this.sma10History(), {x: t, y: sma10 }] : this.sma10History();
    const s30 = sma30 ? [...this.sma30History(), {x: t, y: sma30 }] : this.sma30History();

    if (c.length > 200) c.shift();
    if (o.length > 200) o.shift();
    this.closeHistory.set(c);
    this.openHistory.set(o);
    this.sma10History.set(s10);
    this.sma30History.set(s30);
  }

  private stopAutoRefresh() {
    if (this.refreshSubscription) {
      this.refreshSubscription.unsubscribe();
      this.refreshSubscription = undefined;
    }
  }

  formatDate(timestamp: string): string {
    try {
      return new Date(timestamp).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
    } catch {
      return timestamp;
    }
  }

  formatVolume(volume: number): string {
    if (!volume || volume === 0) return '0';
    if (volume >= 1e9) return (volume / 1e9).toFixed(2) + 'B';
    if (volume >= 1e6) return (volume / 1e6).toFixed(2) + 'M';
    if (volume >= 1e3) return (volume / 1e3).toFixed(2) + 'K';
    return volume.toFixed(2);
  }

  getPriceChangeClass(): string {
    const data = this.cryptoData();
    if (!data || data.price_change_24h === undefined) return '';
    return data.price_change_24h > 0 ? 'positive' : 'negative';
  }

  getVariationClass(): string {
    const data = this.cryptoData();
    if (!data) return '';
    const variation = (data.close - data.open) / data.open;
    return variation > 0 ? 'positive' : 'negative';
  }

  getRSIClass(): string {
    const data = this.cryptoData();
    if (!data || data.rsi === undefined) return 'neutral';
    if (data.rsi <= 30) return 'oversold';
    if (data.rsi >= 70) return 'overbought';
    return 'neutral';
  }

  getRSIStatus(): string {
    const data = this.cryptoData();
    if (!data || data.rsi === undefined) return 'Neutre';
    if (data.rsi <= 30) return 'Survente';
    if (data.rsi >= 70) return 'Surachat';
    return 'Neutre';
  }

  /**
   * 🆕 Méthodes d'aide pour le debug
   */
  getHistoryStatus(): string {
    if (!this.isHistoryLoaded) return 'Pas d\'historique';
    return `${this.closeHistory().length} points historiques`;
  }

  hasChartData(): boolean {
    return this.closeHistory().length > 0 || this.openHistory().length > 0;
  }
}