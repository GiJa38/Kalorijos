/**
 * Kalorijų Skaičiuoklė v3.0 - Pagrindinė Logika
 */

const app = {
    chartInstance: null,
    caloriesChartInstance: null,
    historyTimeframe: 7,
    historyTab: 'macros',
    detectedModels: null,
    selectedDate: null,
    foodFilter: 'all',
    mealFilter: 'all',
    quickAddTab: 'frequent',
    activeMealSlot: 'breakfast',
    selectedIngredientFoodId: null,
    editingFoodId: null,
    editingMealId: null,
    editingConsumedBase: null,
    lastInsightsKey: null,
    lastAiGeneratedMeal: null,
    currentPhotoBase64: null,
    currentPhotoMimeType: null,
    barcodeScanner: null,

    mealSlotsMeta: [
        { key: 'breakfast', label: 'Pusryčiai', icon: 'free_breakfast' },
        { key: 'lunch', label: 'Pietūs', icon: 'lunch_dining' },
        { key: 'dinner', label: 'Vakarienė', icon: 'dinner_dining' },
        { key: 'snack', label: 'Užkandžiai', icon: 'cookie' }
    ],

    // Duomenų struktūra LocalStorage
    data: {
        profile: {
            gender: 'male',
            age: '',
            height: '',
            weight: '',
            activity: '1.2',
            goal: 0,
            avoidDairyInEvening: false,
            geminiApiKey: '',
            selectedAiModel: '',
            tdee: 0,
            macros: { protein: 0, fat: 0, carbs: 0, fiber: 0 }
        },
        foods: [],
        meals: [],
        consumedToday: {
            date: '',
            items: [],
            totalKcal: 0,
            totalProtein: 0,
            totalFat: 0,
            totalCarbs: 0,
            totalFiber: 0,
            weight: 0,
            weightLogged: false
        },
        history: [],
        recentAiSuggestions: [],
        _usageBootstrapped: false
    },

    // Laikinoji atmintis kuriant patiekalą
    tempMeal: {
        ingredients: [],
        totalWeight: 0,
        totalKcal: 0,
        totalProtein: 0,
        totalFat: 0,
        totalCarbs: 0,
        totalFiber: 0
    },

    // --- PAGALBINĖS FUNKCIJOS ---
    getLocalDateStr(dateObj = new Date()) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const d = String(dateObj.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    },

    parseDateStr(dateStr) {
        const [y, m, d] = dateStr.split('-').map(Number);
        return new Date(y, m - 1, d);
    },

    addDaysToDateStr(dateStr, delta) {
        const dt = this.parseDateStr(dateStr);
        dt.setDate(dt.getDate() + delta);
        return this.getLocalDateStr(dt);
    },

    escapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    getDefaultMealSlot() {
        const hour = new Date().getHours();
        if (hour < 11) return 'breakfast';
        if (hour < 16) return 'lunch';
        if (hour < 20) return 'dinner';
        return 'snack';
    },

    inferMealSlot(item) {
        if (item && item.mealType && ['breakfast', 'lunch', 'dinner', 'snack'].includes(item.mealType)) {
            return item.mealType;
        }
        if (item && typeof item.timestamp === 'string' && item.timestamp.includes(':')) {
            const hour = parseInt(item.timestamp.split(':')[0], 10);
            if (!isNaN(hour)) {
                if (hour < 11) return 'breakfast';
                if (hour < 16) return 'lunch';
                if (hour < 20) return 'dinner';
                return 'snack';
            }
        }
        return 'snack';
    },

    showToast(message, type = 'success') {
        const container = document.getElementById('toastContainer');
        if (!container) return;

        const toast = document.createElement('div');
        toast.className = `toast ${type === 'error' ? 'toast-error' : type === 'info' ? 'toast-info' : ''}`;
        const iconName = type === 'error' ? 'error_outline' : type === 'info' ? 'info' : 'check_circle';
        const iconColor = type === 'error' ? 'var(--danger)' : type === 'info' ? 'var(--primary)' : 'var(--success)';

        toast.innerHTML = `
            <span class="material-icons-round" style="font-size: 18px; color: ${iconColor};">${iconName}</span>
            <span>${this.escapeHtml(message)}</span>
        `;
        container.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('toast-out');
            setTimeout(() => toast.remove(), 240);
        }, 2600);
    },

    init() {
        this.data.consumedToday.date = this.getLocalDateStr();
        this.loadData();
        this.selectedDate = this.data.consumedToday.date;
        this.activeMealSlot = this.getDefaultMealSlot();

        this.setupNavigation();
        this.setupDate();
        this.setupProfileForm();
        this.setupAddFoodForm();
        this.setupMealForm();
        this.setupIngredientAutocomplete();
        this.setupConsumeForm();
        this.setupEditConsumedForm();
        this.setupOnlineSearch();
        this.setupQuickCustomLogForm();
        this.setupModalBackdropClose();

        this.updateProfileUI();
        this.calculateDailyNeeds();
        this.updateDateSwitcherUI();
        this.renderFoodsList();
        this.renderMealsList();
        this.renderTodayMeals();
        this.updateSummaryUI();
    },

    setupModalBackdropClose() {
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    if (modal.id === 'barcodeScannerModal') {
                        this.stopBarcodeScanner();
                    } else if (modal.id === 'addMealModal') {
                        this.closeMealModal();
                    } else {
                        this.closeModal(modal.id);
                    }
                }
            });
        });
    },

    resetApp() {
        if (confirm("Ar tikrai norite ištrinti absoliučiai visus duomenis (istoriją, profilio svorį, produktus, patiekalus)?\nTai atstatys programėlę į pradinę būseną.")) {
            localStorage.removeItem('kalorijos_db');
            window.location.reload();
        }
    },

    exportData() {
        const dataStr = localStorage.getItem('kalorijos_db');
        if (!dataStr) return this.showToast("Nerasta jokių duomenų išsaugojimui.", 'error');
        const blob = new Blob([dataStr], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const dateStr = this.getLocalDateStr();
        a.download = `kalorijos_kopija_${dateStr}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        this.showToast("Duomenų kopija atsisiųsta!", 'success');
    },

    importData(event) {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const importedData = JSON.parse(e.target.result);
                if (importedData && importedData.profile) {
                    if (confirm("Ar tikrai norite perrašyti dabartinius duomenis? Programėlė bus perkrauta.")) {
                        localStorage.setItem('kalorijos_db', JSON.stringify(importedData));
                        window.location.reload();
                    }
                } else {
                    this.showToast("Neatpažintas failo formatas.", 'error');
                }
            } catch (err) {
                this.showToast("Klaida skaitant failą.", 'error');
            }
        };
        reader.readAsText(file);
        event.target.value = '';
    },

    // --- DUOMENŲ SAUGOJIMAS IR UŽKROVIMAS ---
    saveData() {
        localStorage.setItem('kalorijos_db', JSON.stringify(this.data));
    },

    loadData() {
        const saved = localStorage.getItem('kalorijos_db');
        const today = this.getLocalDateStr();

        if (!saved) {
            this.data.consumedToday.date = today;
            return;
        }

        const parsed = JSON.parse(saved);
        if (!parsed.history) parsed.history = [];
        if (!parsed.foods) parsed.foods = [];
        if (!parsed.meals) parsed.meals = [];
        if (!parsed.recentAiSuggestions) parsed.recentAiSuggestions = [];

        // Patikriname ar prasidėjo nauja diena
        if (parsed.consumedToday && parsed.consumedToday.date && parsed.consumedToday.date !== today) {
            const oldDay = parsed.consumedToday;
            const hasActivity = (oldDay.totalKcal > 0) ||
                (oldDay.items && oldDay.items.length > 0) ||
                oldDay.weightLogged;

            if (hasActivity) {
                const existingIdx = parsed.history.findIndex(h => h.date === oldDay.date);
                const archiveEntry = {
                    date: oldDay.date,
                    totalKcal: oldDay.totalKcal || 0,
                    totalProtein: oldDay.totalProtein || 0,
                    totalFat: oldDay.totalFat || 0,
                    totalCarbs: oldDay.totalCarbs || 0,
                    totalFiber: oldDay.totalFiber || 0,
                    tdee: oldDay.tdee || (parsed.profile ? parsed.profile.tdee : 0),
                    weight: oldDay.weight || (parsed.profile ? parsed.profile.weight : 0),
                    weightLogged: !!oldDay.weightLogged,
                    items: oldDay.items || []
                };
                if (existingIdx !== -1) {
                    parsed.history[existingIdx] = archiveEntry;
                } else {
                    parsed.history.push(archiveEntry);
                }
            }

            // Jei šiandienos data jau buvo sukurta istorijoje (pvz. retrospektyviai), perkeliam į consumedToday
            const todayHistIdx = parsed.history.findIndex(h => h.date === today);
            if (todayHistIdx !== -1) {
                parsed.consumedToday = parsed.history[todayHistIdx];
                parsed.history.splice(todayHistIdx, 1);
            } else {
                parsed.consumedToday = {
                    date: today,
                    items: [],
                    totalKcal: 0,
                    totalProtein: 0,
                    totalFat: 0,
                    totalCarbs: 0,
                    totalFiber: 0,
                    weight: 0,
                    weightLogged: false
                };
            }
        } else if (!parsed.consumedToday) {
            parsed.consumedToday = {
                date: today,
                items: [],
                totalKcal: 0,
                totalProtein: 0,
                totalFat: 0,
                totalCarbs: 0,
                totalFiber: 0,
                weight: 0,
                weightLogged: false
            };
        }

        // Atgalinis suderinamumas: Skaidulos
        if (parsed.profile && parsed.profile.macros && parsed.profile.macros.fiber === undefined) {
            parsed.profile.macros.fiber = 0;
        }
        if (parsed.consumedToday.totalFiber === undefined) {
            parsed.consumedToday.totalFiber = 0;
        }
        if (parsed.consumedToday.weight === undefined) {
            parsed.consumedToday.weight = 0;
        }

        parsed.history = parsed.history.map(h => {
            if (!h.totalFiber) {
                if (h.items && Array.isArray(h.items)) {
                    h.totalFiber = h.items.reduce((sum, item) => sum + (item.fiber || 0), 0);
                } else {
                    h.totalFiber = 0;
                }
            }
            return h;
        }).sort((a, b) => (a.date || '').localeCompare(b.date || ''));

        // Migracija produktams (skaidulos, mėgstami, dažnumas)
        parsed.foods = parsed.foods.map(f => ({
            ...f,
            fiber: f.fiber !== undefined ? f.fiber : 0,
            isFavorite: !!f.isFavorite,
            useCount: f.useCount || 0,
            lastUsed: f.lastUsed || 0,
            lastAmount: f.lastAmount || null,
            lastUnit: f.lastUnit || null
        }));

        // Migracija receptams (skaidulos, porcijos, mėgstami, dažnumas)
        parsed.meals = parsed.meals.map(m => {
            let calculatedFiber = 0;
            if (m.ingredients && Array.isArray(m.ingredients)) {
                m.ingredients = m.ingredients.map(ing => {
                    if (ing.fiber === undefined) {
                        const food = parsed.foods.find(f => f.id === ing.foodId || f.name === ing.name);
                        if (food && food.fiber > 0) {
                            let multiplier = 0;
                            if (food.kcal > 0) multiplier = ing.kcal / food.kcal;
                            else if (food.protein > 0) multiplier = ing.protein / food.protein;
                            else if (food.carbs > 0) multiplier = ing.carbs / food.carbs;
                            else if (food.fat > 0) multiplier = ing.fat / food.fat;
                            else multiplier = (ing.weight || 0) / 100;
                            ing.fiber = food.fiber * multiplier;
                        } else {
                            ing.fiber = 0;
                        }
                    }
                    calculatedFiber += (ing.fiber || 0);
                    return ing;
                });
            }
            return {
                ...m,
                totalFiber: calculatedFiber,
                fiber: calculatedFiber,
                servings: m.servings && m.servings > 0 ? m.servings : 1,
                isFavorite: !!m.isFavorite,
                useCount: m.useCount || 0,
                lastUsed: m.lastUsed || 0,
                lastAmount: m.lastAmount || null,
                lastUnit: m.lastUnit || null
            };
        });

        // Vienkartinis naudojimo dažnumo paskaičiavimas iš esamos istorijos
        if (!parsed._usageBootstrapped) {
            const countsByName = {};
            const allDays = [...parsed.history, parsed.consumedToday];
            allDays.forEach(day => {
                (day.items || []).forEach(it => {
                    if (!it.name) return;
                    const key = it.name.toLowerCase();
                    countsByName[key] = (countsByName[key] || 0) + 1;
                });
            });
            parsed.foods.forEach(f => {
                const c = countsByName[f.name.toLowerCase()] || 0;
                if (c > f.useCount) f.useCount = c;
            });
            parsed.meals.forEach(m => {
                const c = countsByName[m.name.toLowerCase()] || 0;
                if (c > m.useCount) m.useCount = c;
            });
            parsed._usageBootstrapped = true;
        }

        if (parsed.profile.avoidDairyInEvening === undefined) parsed.profile.avoidDairyInEvening = false;

        this.data = { ...this.data, ...parsed };
        this.saveData();
    },

    // --- DIENOS DUOMENŲ VALDYMAS (ŠIANDIEN IR ANKSTESNĖS DIENOS) ---
    getActiveDayRecord(createIfMissing = false) {
        const targetDate = this.selectedDate || this.data.consumedToday.date;
        if (targetDate === this.data.consumedToday.date) {
            return this.data.consumedToday;
        }

        let histRec = this.data.history.find(h => h.date === targetDate);
        if (!histRec && createIfMissing) {
            histRec = {
                date: targetDate,
                totalKcal: 0,
                totalProtein: 0,
                totalFat: 0,
                totalCarbs: 0,
                totalFiber: 0,
                tdee: this.data.profile.tdee || 0,
                weight: 0,
                weightLogged: false,
                items: []
            };
            this.data.history.push(histRec);
            this.data.history.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        }
        return histRec || null;
    },

    recalculateDayTotals(dayRec) {
        if (!dayRec) return;
        const items = dayRec.items || [];
        dayRec.totalKcal = items.reduce((s, i) => s + (i.kcal || 0), 0);
        dayRec.totalProtein = items.reduce((s, i) => s + (i.protein || 0), 0);
        dayRec.totalFat = items.reduce((s, i) => s + (i.fat || 0), 0);
        dayRec.totalCarbs = items.reduce((s, i) => s + (i.carbs || 0), 0);
        dayRec.totalFiber = items.reduce((s, i) => s + (i.fiber || 0), 0);
    },

    changeDate(deltaDays) {
        const today = this.data.consumedToday.date;
        const nextDate = this.addDaysToDateStr(this.selectedDate || today, deltaDays);
        if (nextDate > today) return; // Neleidžiame eiti į ateitį
        this.selectedDate = nextDate;
        this.updateDateSwitcherUI();
        this.updateSummaryUI();
        this.renderTodayMeals();
    },

    goToToday() {
        this.selectedDate = this.data.consumedToday.date;
        this.updateDateSwitcherUI();
        this.updateSummaryUI();
        this.renderTodayMeals();
    },

    updateDateSwitcherUI() {
        const today = this.data.consumedToday.date;
        const yesterday = this.addDaysToDateStr(today, -1);
        const sel = this.selectedDate || today;

        const labelEl = document.getElementById('selectedDateLabel');
        const backBtn = document.getElementById('backToTodayBtn');
        const nextBtn = document.getElementById('nextDateBtn');
        const headingEl = document.getElementById('dayMealsHeading');

        if (labelEl) {
            const dt = this.parseDateStr(sel);
            const shortFmt = dt.toLocaleDateString('lt-LT', { month: 'long', day: 'numeric' });
            if (sel === today) {
                labelEl.innerText = `Šiandien, ${shortFmt}`;
            } else if (sel === yesterday) {
                labelEl.innerText = `Vakar, ${shortFmt}`;
            } else {
                const weekday = dt.toLocaleDateString('lt-LT', { weekday: 'short' });
                labelEl.innerText = `${weekday.charAt(0).toUpperCase() + weekday.slice(1)}, ${shortFmt}`;
            }
        }

        if (backBtn) backBtn.classList.toggle('hidden', sel === today);
        if (nextBtn) nextBtn.disabled = (sel >= today);
        if (headingEl) {
            headingEl.innerText = sel === today ? 'Šiandien suvalgyta' : sel === yesterday ? 'Vakar suvalgyta' : 'Dienos valgiai';
        }
    },

    // --- NAVIGACIJA IR UI ---
    setupNavigation() {
        const navItems = document.querySelectorAll('.nav-item');
        const views = document.querySelectorAll('.view-section');
        const fab = document.getElementById('fabQuickAdd');

        navItems.forEach(item => {
            item.addEventListener('click', () => {
                navItems.forEach(n => n.classList.remove('active'));
                views.forEach(v => {
                    v.classList.remove('active');
                    v.classList.add('hidden');
                });

                item.classList.add('active');
                const targetId = item.getAttribute('data-target');
                const targetView = document.getElementById(targetId);
                targetView.classList.remove('hidden');
                targetView.classList.add('active');

                // Rodyti FAB tik Suvestinėje ir Virtuvėje
                if (fab) {
                    fab.classList.toggle('hidden', targetId === 'view-profile' || targetId === 'view-history');
                }

                if (targetId === 'view-history') {
                    this.renderHistory();
                } else if (targetId === 'view-summary') {
                    this.updateSummaryUI();
                    this.renderTodayMeals();
                }
            });
        });
    },

    setupDate() {
        const options = { weekday: 'short', month: 'short', day: 'numeric' };
        let dateStr = new Date().toLocaleDateString('lt-LT', options);
        dateStr = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
        const el = document.getElementById('currentDate');
        if (el) el.innerText = dateStr;
    },

    // --- MODALŲ VALDYMAS ---
    showModal(modalId) {
        const m = document.getElementById(modalId);
        if (m) m.classList.add('active');
    },

    closeModal(modalId) {
        const m = document.getElementById(modalId);
        if (m) m.classList.remove('active');
    },

    selectMealSlot(containerId, slot) {
        this.activeMealSlot = slot;
        const container = document.getElementById(containerId);
        if (!container) return;
        container.querySelectorAll('.meal-slot-pill').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.slot === slot);
        });
    },

    getSelectedMealSlot(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return this.activeMealSlot || this.getDefaultMealSlot();
        const active = container.querySelector('.meal-slot-pill.active');
        return active ? active.dataset.slot : this.getDefaultMealSlot();
    },

    clearSearch(inputId) {
        const input = document.getElementById(inputId);
        if (!input) return;
        input.value = '';
        input.dispatchEvent(new Event('input'));
        input.focus();
    },

    // --- PROFILIS IR SKAIČIAVIMAI ---
    setupProfileForm() {
        const form = document.getElementById('profileForm');
        if (!form) return;

        const updateAndCalculate = () => {
            this.data.profile.gender = document.getElementById('gender').value;
            this.data.profile.age = parseFloat(document.getElementById('age').value) || 0;
            this.data.profile.height = parseFloat(document.getElementById('height').value) || 0;
            this.data.profile.weight = parseFloat(document.getElementById('weight').value.replace(',', '.')) || 0;
            this.data.profile.activity = parseFloat(document.getElementById('activity').value) || 1.2;
            this.data.profile.goal = parseFloat(document.getElementById('goal').value) || 0;

            const avoidDairySel = document.getElementById('avoidDairyInEvening');
            if (avoidDairySel) {
                this.data.profile.avoidDairyInEvening = avoidDairySel.value === 'true';
            }

            const geminiApiKeyInput = document.getElementById('geminiApiKey');
            if (geminiApiKeyInput) {
                const newKey = geminiApiKeyInput.value.trim();
                if (this.data.profile.geminiApiKey !== newKey) {
                    this.data.profile.geminiApiKey = newKey;
                    this.data.profile.selectedAiModel = '';
                    this.detectedModels = null;
                }
            }

            this.calculateDailyNeeds();
        };

        form.addEventListener('input', updateAndCalculate);
        form.addEventListener('change', updateAndCalculate);

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            updateAndCalculate();
            this.saveData();
            this.showToast('Profilio nustatymai išsaugoti!', 'success');

            const btn = form.querySelector('button[type="submit"]');
            const originalText = btn.innerText;
            btn.innerText = 'Išsaugota! ✓';
            btn.style.backgroundColor = 'var(--success)';
            setTimeout(() => {
                btn.innerText = originalText;
                btn.style.backgroundColor = '';
            }, 1800);
        });
    },

    updateProfileUI() {
        const p = this.data.profile;
        document.getElementById('gender').value = p.gender || 'male';
        document.getElementById('age').value = p.age || '';
        document.getElementById('height').value = p.height || '';
        document.getElementById('weight').value = p.weight || '';
        document.getElementById('activity').value = p.activity || '1.2';
        document.getElementById('goal').value = p.goal !== undefined ? p.goal : 0;
        if (document.getElementById('avoidDairyInEvening')) {
            document.getElementById('avoidDairyInEvening').value = p.avoidDairyInEvening === true ? 'true' : 'false';
        }
        if (document.getElementById('geminiApiKey')) {
            document.getElementById('geminiApiKey').value = p.geminiApiKey || '';
        }
    },

    calculateDailyNeeds() {
        const p = this.data.profile;
        if (!p.age || !p.height || !p.weight) return;

        let bmr = (10 * p.weight) + (6.25 * p.height) - (5 * p.age);
        bmr += (p.gender === 'male') ? 5 : -161;

        const tdee = bmr * p.activity;
        let targetKcal = Math.round(tdee + (p.goal || 0));

        if (p.gender === 'male' && targetKcal < 1500) targetKcal = 1500;
        if (p.gender === 'female' && targetKcal < 1200) targetKcal = 1200;

        const protein = Math.round((targetKcal * 0.30) / 4);
        const fat = Math.round((targetKcal * 0.30) / 9);
        const carbs = Math.round((targetKcal * 0.40) / 4);
        const fiber = Math.round((targetKcal / 1000) * 14);

        p.tdee = targetKcal;
        p.macros = { protein, fat, carbs, fiber };

        const profileTdeeEl = document.getElementById('profileTDEE');
        if (profileTdeeEl) profileTdeeEl.innerText = p.tdee;

        const profileMacrosEl = document.getElementById('profileMacrosSummary');
        if (profileMacrosEl) {
            profileMacrosEl.innerText = `Baltymai: ${protein}g · Riebalai: ${fat}g · Angliavandeniai: ${carbs}g · Skaidulos: ${fiber}g`;
        }

        this.updateSummaryUI();
    },

    // --- SUVESTINĖS ATNAUJINIMAS ---
    updateSummaryUI() {
        const p = this.data.profile;
        const dayRec = this.getActiveDayRecord(false) || {
            totalKcal: 0, totalProtein: 0, totalFat: 0, totalCarbs: 0, totalFiber: 0
        };

        const isToday = (this.selectedDate || this.data.consumedToday.date) === this.data.consumedToday.date;
        const targetKcal = isToday ? (p.tdee || 0) : (dayRec.tdee || p.tdee || 0);
        const maintenanceKcal = Math.max(0, targetKcal - (p.goal || 0));

        const consumedKcal = dayRec.totalKcal || 0;
        const remaining = targetKcal - consumedKcal;

        const remEl = document.getElementById('caloriesRemaining');
        const remLabelEl = document.getElementById('caloriesRemainingLabel');

        if (remEl && remLabelEl) {
            if (remaining >= 0) {
                remEl.innerText = Math.round(remaining);
                remEl.style.color = 'var(--text-main)';
                remLabelEl.innerText = 'Liko kcal';
                remLabelEl.style.color = 'var(--text-muted)';
            } else {
                remEl.innerText = `+${Math.round(Math.abs(remaining))}`;
                remEl.style.color = 'var(--danger)';
                remLabelEl.innerText = 'Viršyta kcal';
                remLabelEl.style.color = 'var(--danger)';
            }
        }

        const consumedDisplay = document.getElementById('caloriesConsumed');
        if (consumedDisplay) consumedDisplay.innerText = Math.round(consumedKcal);

        const baseGoalDisplay = document.getElementById('summaryBaseGoal');
        if (baseGoalDisplay) baseGoalDisplay.innerText = Math.round(targetKcal);

        const maintGoalDisplay = document.getElementById('summaryMaintenanceGoal');
        if (maintGoalDisplay) maintGoalDisplay.innerText = Math.round(maintenanceKcal);

        // Makroelementai
        document.getElementById('proteinEaten').innerText = Math.round((dayRec.totalProtein || 0) * 10) / 10;
        document.getElementById('proteinGoal').innerText = p.macros.protein || 0;

        document.getElementById('fatEaten').innerText = Math.round((dayRec.totalFat || 0) * 10) / 10;
        document.getElementById('fatGoal').innerText = p.macros.fat || 0;

        document.getElementById('carbsEaten').innerText = Math.round((dayRec.totalCarbs || 0) * 10) / 10;
        document.getElementById('carbsGoal').innerText = p.macros.carbs || 0;

        document.getElementById('fiberEaten').innerText = Math.round((dayRec.totalFiber || 0) * 10) / 10;
        document.getElementById('fiberGoal').innerText = p.macros.fiber || 0;

        const pPercent = p.macros.protein ? Math.min(((dayRec.totalProtein || 0) / p.macros.protein) * 100, 100) : 0;
        const fPercent = p.macros.fat ? Math.min(((dayRec.totalFat || 0) / p.macros.fat) * 100, 100) : 0;
        const cPercent = p.macros.carbs ? Math.min(((dayRec.totalCarbs || 0) / p.macros.carbs) * 100, 100) : 0;
        const fibPercent = p.macros.fiber ? Math.min(((dayRec.totalFiber || 0) / p.macros.fiber) * 100, 100) : 0;

        document.querySelector('.protein-fill').style.width = `${pPercent}%`;
        document.querySelector('.fat-fill').style.width = `${fPercent}%`;
        document.querySelector('.carbs-fill').style.width = `${cPercent}%`;
        const fibFill = document.querySelector('.fiber-fill');
        if (fibFill) fibFill.style.width = `${fibPercent}%`;

        const circle = document.querySelector('.circular-progress');
        const calPercent = targetKcal ? Math.min((consumedKcal / targetKcal) * 100, 100) : 0;
        const ringColor = remaining < 0 ? 'var(--danger)' : 'var(--primary)';
        circle.style.background = `conic-gradient(${ringColor} ${calPercent}%, rgba(255,255,255,0.06) 0%)`;
    },

    // --- PRODUKTŲ IR RECEPTŲ MĖGSTAMI / TRYNIMAS ---
    toggleFavorite(type, id) {
        const arr = type === 'food' ? this.data.foods : this.data.meals;
        const item = arr.find(x => x.id === id);
        if (!item) return;
        item.isFavorite = !item.isFavorite;
        this.saveData();
        if (type === 'food') {
            this.renderFoodsList(document.getElementById('foodSearch')?.value || '');
        } else {
            this.renderMealsList(document.getElementById('mealSearch')?.value || '');
        }
        this.showToast(item.isFavorite ? `Pridėta prie mėgstamų ★` : `Pašalinta iš mėgstamų`, 'info');
    },

    deleteFood(id) {
        if (!confirm('Ar tikrai norite ištrinti šį produktą?')) return;
        this.data.foods = this.data.foods.filter(f => f.id !== id);
        this.saveData();
        this.renderFoodsList(document.getElementById('foodSearch')?.value || '');
        this.showToast('Produktas ištrintas.', 'info');
    },

    deleteMeal(id) {
        if (!confirm('Ar tikrai norite ištrinti šį patiekalą?')) return;
        this.data.meals = this.data.meals.filter(m => m.id !== id);
        this.saveData();
        this.renderMealsList(document.getElementById('mealSearch')?.value || '');
        this.showToast('Patiekalas ištrintas.', 'info');
    },

    deleteConsumedItem(id) {
        const dayRec = this.getActiveDayRecord(false);
        if (!dayRec || !dayRec.items) return;
        const item = dayRec.items.find(i => i.id === id);
        if (!item) return;

        if (!confirm(`Pašalinti „${item.name}“?`)) return;

        dayRec.items = dayRec.items.filter(i => i.id !== id);
        this.recalculateDayTotals(dayRec);
        this.saveData();
        this.updateSummaryUI();
        this.renderTodayMeals();
        this.showToast(`Pašalinta: ${item.name}`, 'info');
    },

    // --- PRODUKTŲ VALDYMAS ---
    setFoodFilter(filter) {
        this.foodFilter = filter;
        document.querySelectorAll('#foodFilterChips .filter-chip').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.filter === filter);
        });
        this.renderFoodsList(document.getElementById('foodSearch')?.value || '');
    },

    setMealFilter(filter) {
        this.mealFilter = filter;
        document.querySelectorAll('#mealFilterChips .filter-chip').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.filter === filter);
        });
        this.renderMealsList(document.getElementById('mealSearch')?.value || '');
    },

    setupAddFoodForm() {
        this.editingFoodId = null;
        const form = document.getElementById('addProductForm');
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const unit = document.getElementById('newFoodUnit')?.value || 'g';
            const foodData = {
                name: document.getElementById('newFoodName').value.trim(),
                unit: unit,
                weightPerUnit: unit === 'vnt' ? (parseFloat(document.getElementById('newFoodWeightPerUnit').value.replace(',', '.')) || 0) : 0,
                kcal: parseFloat(document.getElementById('newFoodKcal').value.replace(',', '.')) || 0,
                protein: parseFloat(document.getElementById('newFoodProtein').value.replace(',', '.')) || 0,
                fat: parseFloat(document.getElementById('newFoodFat').value.replace(',', '.')) || 0,
                carbs: parseFloat(document.getElementById('newFoodCarbs').value.replace(',', '.')) || 0,
                fiber: parseFloat(document.getElementById('newFoodFiber').value.replace(',', '.')) || 0
            };

            if (this.editingFoodId !== null) {
                const idx = this.data.foods.findIndex(f => f.id === this.editingFoodId);
                if (idx !== -1) {
                    this.data.foods[idx] = { ...this.data.foods[idx], ...foodData };
                }
                this.editingFoodId = null;
                this.showToast(`Atnaujinta: ${foodData.name}`);
            } else {
                const newFood = {
                    id: Date.now() + Math.floor(Math.random() * 10000),
                    ...foodData,
                    isFavorite: false,
                    useCount: 0,
                    lastUsed: 0,
                    lastAmount: null,
                    lastUnit: null
                };
                this.data.foods.push(newFood);
                this.showToast(`Išsaugota: ${foodData.name}`);
            }

            this.saveData();
            this.renderFoodsList(document.getElementById('foodSearch')?.value || '');
            this.closeModal('addProductModal');
            form.reset();
            const wpuGroup = document.getElementById('weightPerUnitGroup');
            if (wpuGroup) wpuGroup.style.display = 'none';
        });

        const foodSearch = document.getElementById('foodSearch');
        const clearBtn = document.getElementById('clearFoodSearchBtn');
        foodSearch.addEventListener('input', (e) => {
            if (clearBtn) clearBtn.classList.toggle('hidden', !e.target.value);
            this.renderFoodsList(e.target.value);
        });
    },

    openAddFoodModal() {
        this.editingFoodId = null;
        document.getElementById('addProductForm').reset();
        document.getElementById('addProductModal').querySelector('h2').innerText = 'Naujas Produktas';
        document.getElementById('addProductModal').querySelector('button[type="submit"]').innerText = 'Išsaugoti produktą';
        const wpuGroup = document.getElementById('weightPerUnitGroup');
        if (wpuGroup) wpuGroup.style.display = 'none';
        this.showModal('addProductModal');
    },

    editFood(id) {
        const food = this.data.foods.find(f => f.id === id);
        if (!food) return;

        this.editingFoodId = id;
        document.getElementById('newFoodName').value = food.name;
        document.getElementById('newFoodUnit').value = food.unit || 'g';

        const wpuGroup = document.getElementById('weightPerUnitGroup');
        if (wpuGroup) wpuGroup.style.display = (food.unit === 'vnt') ? 'block' : 'none';

        document.getElementById('newFoodWeightPerUnit').value = food.weightPerUnit || '';
        document.getElementById('newFoodKcal').value = food.kcal;
        document.getElementById('newFoodProtein').value = food.protein;
        document.getElementById('newFoodFat').value = food.fat;
        document.getElementById('newFoodCarbs').value = food.carbs;
        document.getElementById('newFoodFiber').value = food.fiber || 0;

        document.getElementById('addProductModal').querySelector('h2').innerText = 'Redaguoti Produktą';
        document.getElementById('addProductModal').querySelector('button[type="submit"]').innerText = 'Išsaugoti pakeitimus';

        this.showModal('addProductModal');
    },

    onFoodUnitChange() {
        const unit = document.getElementById('newFoodUnit')?.value;
        const group = document.getElementById('weightPerUnitGroup');
        if (group) group.style.display = (unit === 'vnt') ? 'block' : 'none';
    },

    sortKitchenItems(items, sortMode) {
        return [...items].sort((a, b) => {
            if (sortMode === 'usage') {
                const useDiff = (b.useCount || 0) - (a.useCount || 0);
                if (useDiff !== 0) return useDiff;
                const favDiff = (b.isFavorite ? 1 : 0) - (a.isFavorite ? 1 : 0);
                if (favDiff !== 0) return favDiff;
                return a.name.localeCompare(b.name, 'lt');
            }
            if (sortMode === 'recent') {
                return (b.id || 0) - (a.id || 0);
            }
            // alpha (mėgstami vis tiek šiek tiek prioritetizuoti? Ne, A-Ž tikra abėcėlė)
            return a.name.localeCompare(b.name, 'lt');
        });
    },

    renderFoodsList(filterText = '') {
        const list = document.getElementById('foodsList');
        const badge = document.getElementById('foodsCountBadge');
        if (badge) badge.innerText = this.data.foods.length;
        if (!list) return;
        list.innerHTML = '';

        const q = filterText.toLowerCase().trim();
        let filtered = this.data.foods.filter(f => f.name.toLowerCase().includes(q));

        if (this.foodFilter === 'favorites') {
            filtered = filtered.filter(f => f.isFavorite);
        } else if (this.foodFilter === 'frequent') {
            filtered = filtered.filter(f => (f.useCount || 0) > 0);
        }

        const sortMode = document.getElementById('foodSort')?.value || 'usage';
        filtered = this.sortKitchenItems(filtered, sortMode);

        if (filtered.length === 0) {
            let emptyMsg = 'Produktų nerasta.';
            if (this.foodFilter === 'favorites' && !q) emptyMsg = 'Pažymėkite produktus žvaigždute ★, kad jie atsirastų čia.';
            if (this.foodFilter === 'frequent' && !q) emptyMsg = 'Dažniausiai valgomi produktai atsiras čia automatiškai.';
            list.innerHTML = `<li class="empty-state">${emptyMsg}</li>`;
            return;
        }

        filtered.forEach(food => {
            const li = document.createElement('li');
            li.className = 'glass-card kitchen-item-card';
            const unitLabel = food.unit === 'vnt' ? '1 vnt' : `100${food.unit || 'g'}`;
            const usageHtml = food.useCount > 0 ? `<span class="usage-pill">${food.useCount}×</span>` : '';

            li.innerHTML = `
                <button class="icon-btn star-btn ${food.isFavorite ? 'is-fav' : ''}" onclick="app.toggleFavorite('food', ${food.id})" title="Mėgstamas">
                    <span class="material-icons-round">${food.isFavorite ? 'star' : 'star_border'}</span>
                </button>
                <div class="kitchen-item-info">
                    <div class="kitchen-item-title-row">
                        <span class="kitchen-item-title">${this.escapeHtml(food.name)}</span>
                        ${usageHtml}
                    </div>
                    <div class="kitchen-item-sub">
                        ${unitLabel}: <strong style="color: var(--text-main);">${Math.round(food.kcal)} kcal</strong> · B:${food.protein} R:${food.fat} A:${food.carbs} S:${food.fiber || 0}
                    </div>
                </div>
                <div class="kitchen-item-actions">
                    <button class="icon-btn" onclick="app.editFood(${food.id})" title="Redaguoti">
                        <span class="material-icons-round" style="color: var(--primary); font-size: 20px;">edit</span>
                    </button>
                    <button class="icon-btn" onclick="app.deleteFood(${food.id})" title="Ištrinti">
                        <span class="material-icons-round" style="color: var(--danger); font-size: 20px;">delete</span>
                    </button>
                    <button class="icon-btn" onclick="app.openConsumeModal(${food.id}, 'food')" title="Valgyti">
                        <span class="material-icons-round" style="color: var(--success); font-size: 24px;">add_circle</span>
                    </button>
                </div>
            `;
            list.appendChild(li);
        });
    },

    // --- PATIEKALŲ (RECEPTŲ) KŪRIMAS ---
    openAddMealModal() {
        this.editingMealId = null;
        this.tempMeal = { ingredients: [], totalWeight: 0, totalKcal: 0, totalProtein: 0, totalFat: 0, totalCarbs: 0, totalFiber: 0 };
        document.getElementById('mealName').value = '';
        document.getElementById('mealServings').value = '1';
        document.getElementById('ingredientInput').value = '';
        document.getElementById('ingredientWeight').value = '';
        this.selectedIngredientFoodId = null;
        document.getElementById('addMealModal').querySelector('h2').innerText = 'Kurti Patiekalą';
        document.getElementById('saveMealBtn').innerText = 'Išsaugoti patiekalą';
        this.renderTempIngredients();
        this.calculateTempMeal();
        this.showModal('addMealModal');
    },

    closeMealModal() {
        this.closeModal('addMealModal');
        this.editingMealId = null;
        this.selectedIngredientFoodId = null;
        this.tempMeal = { ingredients: [], totalWeight: 0, totalKcal: 0, totalProtein: 0, totalFat: 0, totalCarbs: 0, totalFiber: 0 };
        document.getElementById('mealName').value = '';
        document.getElementById('mealServings').value = '1';
        document.getElementById('ingredientDropdown')?.classList.add('hidden');
        this.renderTempIngredients();
        this.calculateTempMeal();
    },

    setupIngredientAutocomplete() {
        const input = document.getElementById('ingredientInput');
        const dropdown = document.getElementById('ingredientDropdown');
        if (!input || !dropdown) return;

        const renderDropdown = () => {
            const q = input.value.trim().toLowerCase();
            const matches = this.sortKitchenItems(
                this.data.foods.filter(f => f.name.toLowerCase().includes(q)),
                'usage'
            ).slice(0, 12);

            if (matches.length === 0) {
                dropdown.innerHTML = '<div class="autocomplete-item" style="color:var(--text-muted); cursor:default;">Produktų nerasta</div>';
            } else {
                dropdown.innerHTML = matches.map(f => {
                    const unitLbl = f.unit === 'vnt' ? '1 vnt' : `100${f.unit || 'g'}`;
                    return `
                        <div class="autocomplete-item" data-food-id="${f.id}">
                            <span>${f.isFavorite ? '★ ' : ''}${this.escapeHtml(f.name)}</span>
                            <span style="color:var(--text-muted); font-size:11px;">${Math.round(f.kcal)} kcal / ${unitLbl}</span>
                        </div>
                    `;
                }).join('');

                dropdown.querySelectorAll('.autocomplete-item[data-food-id]').forEach(el => {
                    el.addEventListener('mousedown', (e) => {
                        e.preventDefault();
                        const fid = parseInt(el.dataset.foodId, 10);
                        const food = this.data.foods.find(f => f.id === fid);
                        if (!food) return;
                        this.selectedIngredientFoodId = food.id;
                        input.value = food.name;
                        dropdown.classList.add('hidden');

                        const unitSel = document.getElementById('ingredientUnit');
                        if (unitSel) {
                            unitSel.value = food.unit === 'vnt' ? 'vnt' : '1';
                        }
                        const weightInput = document.getElementById('ingredientWeight');
                        if (weightInput) weightInput.focus();
                    });
                });
            }
            dropdown.classList.remove('hidden');
        };

        input.addEventListener('focus', renderDropdown);
        input.addEventListener('input', () => {
            this.selectedIngredientFoodId = null;
            renderDropdown();
        });
        input.addEventListener('blur', () => {
            setTimeout(() => dropdown.classList.add('hidden'), 150);
        });
    },

    setupMealForm() {
        this.editingMealId = null;

        const mealSearchInput = document.getElementById('mealSearch');
        const clearBtn = document.getElementById('clearMealSearchBtn');
        if (mealSearchInput) {
            mealSearchInput.addEventListener('input', (e) => {
                if (clearBtn) clearBtn.classList.toggle('hidden', !e.target.value);
                this.renderMealsList(e.target.value);
            });
        }

        const form = document.getElementById('addMealForm');
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (this.tempMeal.ingredients.length === 0) return this.showToast('Pridėkite bent vieną ingredientą!', 'error');

            const servings = Math.max(0.5, parseFloat((document.getElementById('mealServings')?.value || '1').replace(',', '.')) || 1);
            const mealName = document.getElementById('mealName').value.trim();

            if (this.editingMealId !== null) {
                const idx = this.data.meals.findIndex(m => m.id === this.editingMealId);
                if (idx !== -1) {
                    this.data.meals[idx] = {
                        ...this.data.meals[idx],
                        name: mealName,
                        servings: servings,
                        ingredients: [...this.tempMeal.ingredients],
                        totalWeight: this.tempMeal.totalWeight,
                        kcal: this.tempMeal.totalKcal,
                        protein: this.tempMeal.totalProtein,
                        fat: this.tempMeal.totalFat,
                        carbs: this.tempMeal.totalCarbs,
                        fiber: this.tempMeal.totalFiber,
                        totalFiber: this.tempMeal.totalFiber
                    };
                }
                this.editingMealId = null;
                this.showToast(`Patiekalas atnaujintas: ${mealName}`);
            } else {
                const newMeal = {
                    id: Date.now() + Math.floor(Math.random() * 10000),
                    name: mealName,
                    servings: servings,
                    ingredients: [...this.tempMeal.ingredients],
                    totalWeight: this.tempMeal.totalWeight,
                    kcal: this.tempMeal.totalKcal,
                    protein: this.tempMeal.totalProtein,
                    fat: this.tempMeal.totalFat,
                    carbs: this.tempMeal.totalCarbs,
                    fiber: this.tempMeal.totalFiber,
                    totalFiber: this.tempMeal.totalFiber,
                    isFavorite: false,
                    useCount: 0,
                    lastUsed: 0,
                    lastAmount: null,
                    lastUnit: null
                };
                this.data.meals.push(newMeal);
                this.showToast(`Patiekalas sukurtas: ${mealName}`);
            }

            this.saveData();
            this.renderMealsList(document.getElementById('mealSearch')?.value || '');
            this.closeMealModal();
        });
    },

    editMeal(id) {
        const meal = this.data.meals.find(m => m.id === id);
        if (!meal) return;

        this.editingMealId = id;
        this.tempMeal = {
            ingredients: [...meal.ingredients],
            totalWeight: meal.totalWeight,
            totalKcal: meal.kcal,
            totalProtein: meal.protein,
            totalFat: meal.fat,
            totalCarbs: meal.carbs,
            totalFiber: meal.fiber || meal.totalFiber || 0
        };

        document.getElementById('mealName').value = meal.name;
        document.getElementById('mealServings').value = meal.servings || 1;
        document.getElementById('addMealModal').querySelector('h2').innerText = 'Redaguoti Patiekalą';
        document.getElementById('saveMealBtn').innerText = 'Išsaugoti pakeitimus';

        this.renderTempIngredients();
        this.calculateTempMeal();
        this.showModal('addMealModal');
    },

    addIngredientToMeal() {
        const inputStr = document.getElementById('ingredientInput').value.trim();
        const weightInput = document.getElementById('ingredientWeight');
        const unitSelect = document.getElementById('ingredientUnit');

        const amount = parseFloat((weightInput.value || '').replace(',', '.'));
        const unitValue = unitSelect.value;
        const isVnt = unitValue === 'vnt';

        if (!inputStr || !amount || amount <= 0) {
            return this.showToast('Pasirinkite produktą ir įveskite kiekį!', 'error');
        }

        let food = this.selectedIngredientFoodId
            ? this.data.foods.find(f => f.id === this.selectedIngredientFoodId)
            : null;
        if (!food) {
            food = this.data.foods.find(f => f.name.toLowerCase() === inputStr.toLowerCase());
        }
        if (!food) return this.showToast('Pasirinkite produktą iš sąrašo!', 'error');

        if (!isVnt) {
            const unitMultiplierNum = parseFloat(unitValue) || 1;
            const weightInGrams = amount * unitMultiplierNum;
            let ratio = weightInGrams / 100;
            if (food.unit === 'vnt' && food.weightPerUnit > 0) {
                ratio = weightInGrams / food.weightPerUnit;
            }
            const displayAmountStr = `${amount} ${unitSelect.options[unitSelect.selectedIndex].text}`;

            this.tempMeal.ingredients.push({
                id: Date.now() + Math.floor(Math.random() * 10000),
                foodId: food.id,
                name: food.name,
                weight: weightInGrams,
                displayAmount: displayAmountStr,
                kcal: food.kcal * ratio,
                protein: food.protein * ratio,
                fat: food.fat * ratio,
                carbs: food.carbs * ratio,
                fiber: (food.fiber || 0) * ratio
            });
        } else {
            const weightInGrams = amount * (food.weightPerUnit || 0);
            const displayAmountStr = `${amount} vnt`;

            this.tempMeal.ingredients.push({
                id: Date.now() + Math.floor(Math.random() * 10000),
                foodId: food.id,
                name: food.name,
                weight: weightInGrams,
                displayAmount: displayAmountStr,
                kcal: food.kcal * amount,
                protein: food.protein * amount,
                fat: food.fat * amount,
                carbs: food.carbs * amount,
                fiber: (food.fiber || 0) * amount
            });
        }

        this.calculateTempMeal();
        this.renderTempIngredients();
        document.getElementById('ingredientInput').value = '';
        weightInput.value = '';
        this.selectedIngredientFoodId = null;
    },

    removeTempIngredient(id) {
        this.tempMeal.ingredients = this.tempMeal.ingredients.filter(i => i.id !== id);
        this.calculateTempMeal();
        this.renderTempIngredients();
    },

    calculateTempMeal() {
        let weight = 0, kcal = 0, protein = 0, fat = 0, carbs = 0, fiber = 0;

        this.tempMeal.ingredients.forEach(i => {
            weight += (i.weight || 0);
            kcal += (i.kcal || 0);
            protein += (i.protein || 0);
            fat += (i.fat || 0);
            carbs += (i.carbs || 0);
            fiber += (i.fiber || 0);
        });

        this.tempMeal.totalWeight = weight;
        this.tempMeal.totalKcal = kcal;
        this.tempMeal.totalProtein = protein;
        this.tempMeal.totalFat = fat;
        this.tempMeal.totalCarbs = carbs;
        this.tempMeal.totalFiber = fiber;

        const servings = Math.max(0.5, parseFloat((document.getElementById('mealServings')?.value || '1').replace(',', '.')) || 1);

        document.getElementById('mealTotalWeight').innerText = Math.round(weight);
        document.getElementById('mealTotalKcal').innerText = Math.round(kcal);
        const perServingEl = document.getElementById('mealPerServingKcal');
        if (perServingEl) perServingEl.innerText = Math.round(kcal / servings);

        const btn = document.getElementById('saveMealBtn');
        if (btn) btn.disabled = this.tempMeal.ingredients.length === 0;
    },

    renderTempIngredients() {
        const list = document.getElementById('mealIngredientsList');
        if (!list) return;
        list.innerHTML = '';

        if (this.tempMeal.ingredients.length === 0) {
            list.innerHTML = '<li class="empty-state" style="padding: 5px; font-size: 12px;">Kol kas ingredientų nėra.</li>';
            return;
        }

        this.tempMeal.ingredients.forEach(i => {
            const li = document.createElement('li');
            li.style.display = 'flex';
            li.style.justifyContent = 'space-between';
            li.style.alignItems = 'center';
            li.style.borderBottom = '1px solid var(--glass-border)';
            li.style.padding = '6px 0';
            li.style.fontSize = '13px';

            li.innerHTML = `
                <div>${this.escapeHtml(i.name)} <span style="color:var(--text-muted)">(${this.escapeHtml(i.displayAmount || Math.round(i.weight) + 'g')})</span></div>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <span style="color: var(--text-muted); font-size: 12px;">${Math.round(i.kcal)} kcal</span>
                    <button type="button" class="icon-btn" style="padding: 2px; color: var(--danger)" onclick="app.removeTempIngredient(${i.id})">
                        <span class="material-icons-round" style="font-size: 18px;">delete</span>
                    </button>
                </div>
            `;
            list.appendChild(li);
        });
    },

    renderMealsList(filterText = '') {
        const list = document.getElementById('mealsList');
        const badge = document.getElementById('mealsCountBadge');
        if (badge) badge.innerText = this.data.meals.length;
        if (!list) return;
        list.innerHTML = '';

        const q = filterText.toLowerCase().trim();
        let filtered = this.data.meals.filter(m => m.name.toLowerCase().includes(q));

        if (this.mealFilter === 'favorites') {
            filtered = filtered.filter(m => m.isFavorite);
        } else if (this.mealFilter === 'frequent') {
            filtered = filtered.filter(m => (m.useCount || 0) > 0);
        }

        const sortMode = document.getElementById('mealSort')?.value || 'usage';
        filtered = this.sortKitchenItems(filtered, sortMode);

        if (filtered.length === 0) {
            let emptyMsg = filterText ? 'Receptų nerasta.' : 'Dar nesukūrėte jokių patiekalų.';
            if (this.mealFilter === 'favorites' && !q) emptyMsg = 'Pažymėkite receptus žvaigždute ★, kad jie būtų čia.';
            if (this.mealFilter === 'frequent' && !q) emptyMsg = 'Dažniausiai valgomi receptai atsiras čia automatiškai.';
            list.innerHTML = `<li class="empty-state">${emptyMsg}</li>`;
            return;
        }

        filtered.forEach(meal => {
            const li = document.createElement('li');
            li.className = 'glass-card kitchen-item-card';

            const servings = meal.servings && meal.servings > 0 ? meal.servings : 1;
            const kcalPerServing = Math.round(meal.kcal / servings);
            const protPerServing = ((meal.protein || 0) / servings).toFixed(1);
            const fatPerServing = ((meal.fat || 0) / servings).toFixed(1);
            const carbPerServing = ((meal.carbs || 0) / servings).toFixed(1);
            const fiberPerServing = ((meal.fiber || meal.totalFiber || 0) / servings).toFixed(1);
            const kcalPer100 = meal.totalWeight > 0 ? Math.round((meal.kcal / meal.totalWeight) * 100) : 0;
            const usageHtml = meal.useCount > 0 ? `<span class="usage-pill">${meal.useCount}×</span>` : '';

            li.innerHTML = `
                <button class="icon-btn star-btn ${meal.isFavorite ? 'is-fav' : ''}" onclick="app.toggleFavorite('meal', ${meal.id})" title="Mėgstamas">
                    <span class="material-icons-round">${meal.isFavorite ? 'star' : 'star_border'}</span>
                </button>
                <div class="kitchen-item-info">
                    <div class="kitchen-item-title-row">
                        <span class="kitchen-item-title">${this.escapeHtml(meal.name)}</span>
                        ${usageHtml}
                    </div>
                    <div class="kitchen-item-sub">
                        1 porc. (${servings} iš viso): <strong style="color: var(--text-main);">${kcalPerServing} kcal</strong> · B:${protPerServing} R:${fatPerServing} A:${carbPerServing} S:${fiberPerServing}
                        ${meal.totalWeight > 0 ? `<br>100g: ~${kcalPer100} kcal · Puodas: ${Math.round(meal.totalWeight)}g` : ''}
                    </div>
                </div>
                <div class="kitchen-item-actions">
                    <button class="icon-btn" onclick="app.editMeal(${meal.id})" title="Redaguoti">
                        <span class="material-icons-round" style="color: var(--primary); font-size: 20px;">edit</span>
                    </button>
                    <button class="icon-btn" onclick="app.deleteMeal(${meal.id})" title="Ištrinti">
                        <span class="material-icons-round" style="color: var(--danger); font-size: 20px;">delete</span>
                    </button>
                    <button class="icon-btn" onclick="app.openConsumeModal(${meal.id}, 'meal')" title="Valgyti">
                        <span class="material-icons-round" style="color: var(--success); font-size: 24px;">add_circle</span>
                    </button>
                </div>
            `;
            list.appendChild(li);
        });
    },

    // --- MAISTO SUVARTOJIMAS (FIKSAVIMAS IR REDAGAVIMAS) ---
    computeConsumePreview(item, type, amount, unitVal) {
        if (!item || !amount || amount <= 0) {
            return { ratio: 0, weightInGrams: 0, kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0 };
        }

        let ratio = 0;
        let weightInGrams = 0;

        if (type === 'food') {
            if (unitVal === 'vnt') {
                ratio = amount;
                weightInGrams = amount * (item.weightPerUnit || 0);
            } else {
                const mult = unitVal === '1_ml' ? 1 : (parseFloat(unitVal) || 1);
                weightInGrams = amount * mult;
                if (item.unit === 'vnt') {
                    const wpu = item.weightPerUnit || 1;
                    ratio = weightInGrams / wpu;
                } else {
                    ratio = weightInGrams / 100;
                }
            }
        } else {
            // meal
            const servings = item.servings && item.servings > 0 ? item.servings : 1;
            if (unitVal === 'portion') {
                ratio = amount / servings;
                weightInGrams = item.totalWeight ? (item.totalWeight * ratio) : 0;
            } else {
                const mult = unitVal === '1_ml' ? 1 : (parseFloat(unitVal) || 1);
                weightInGrams = amount * mult;
                ratio = item.totalWeight > 0 ? (weightInGrams / item.totalWeight) : (amount / servings);
            }
        }

        return {
            ratio,
            weightInGrams,
            kcal: (item.kcal || 0) * ratio,
            protein: (item.protein || 0) * ratio,
            fat: (item.fat || 0) * ratio,
            carbs: (item.carbs || 0) * ratio,
            fiber: (item.fiber || item.totalFiber || 0) * ratio
        };
    },

    formatUnitLabel(amount, unitVal, weightInGrams, item, type) {
        if (unitVal === 'vnt') return `${amount} vnt`;
        if (unitVal === 'portion') {
            const gInfo = weightInGrams > 0 ? ` (~${Math.round(weightInGrams)}g)` : '';
            return `${amount} porc.${gInfo}`;
        }
        if (unitVal === '1') return `${amount} g`;
        if (unitVal === '1_ml') return `${amount} ml`;
        const map = { '5': 'a.š.', '15': 'v.š.', '250': 'stikl.' };
        const lbl = map[unitVal] || 'g';
        return `${amount} ${lbl} (${Math.round(weightInGrams)}g)`;
    },

    renderConsumeQuickChips(unitVal) {
        const container = document.getElementById('consumeQuickChips');
        if (!container) return;

        let presets = [];
        if (unitVal === 'portion' || unitVal === 'vnt') {
            presets = [0.5, 1, 1.5, 2];
        } else if (unitVal === '5' || unitVal === '15' || unitVal === '250') {
            presets = [0.5, 1, 2, 3];
        } else {
            presets = [50, 100, 150, 200, 250];
        }

        const unitSuffix = unitVal === 'portion' ? ' porc.' : unitVal === 'vnt' ? ' vnt' : unitVal === '1_ml' ? ' ml' : unitVal === '1' ? ' g' : '';
        container.innerHTML = presets.map(v =>
            `<button type="button" class="quick-amount-chip" onclick="app.applyConsumeChip(${v})">${v}${unitSuffix}</button>`
        ).join('');
    },

    applyConsumeChip(val) {
        const weightInput = document.getElementById('consumeWeight');
        if (!weightInput) return;
        weightInput.value = val;
        weightInput.dispatchEvent(new Event('input'));
    },

    openConsumeModal(id, type, mealSlot = null) {
        const item = type === 'food'
            ? this.data.foods.find(f => f.id === id)
            : this.data.meals.find(m => m.id === id);

        if (!item) return;

        document.getElementById('consumeModalTitle').innerText = item.name;
        document.getElementById('consumeItemId').value = id;
        document.getElementById('consumeItemType').value = type;

        const slot = mealSlot || this.activeMealSlot || this.getDefaultMealSlot();
        this.selectMealSlot('consumeMealSlotPills', slot);

        const weightInput = document.getElementById('consumeWeight');
        const unitSelect = document.getElementById('consumeUnit');

        const portionOpt = unitSelect.querySelector('option[value="portion"]');
        const vntOpt = unitSelect.querySelector('option[value="vnt"]');

        if (portionOpt) {
            if (type === 'meal') {
                const servings = item.servings && item.servings > 0 ? item.servings : 1;
                const gPerPortion = item.totalWeight > 0 ? ` (~${Math.round(item.totalWeight / servings)}g)` : '';
                portionOpt.innerText = `Porcija${gPerPortion}`;
                portionOpt.style.display = 'block';
                portionOpt.disabled = false;
            } else {
                portionOpt.style.display = 'none';
                portionOpt.disabled = true;
            }
        }

        if (vntOpt) {
            const showVnt = (type === 'food' && item.unit === 'vnt');
            vntOpt.style.display = showVnt ? 'block' : 'none';
            vntOpt.disabled = !showVnt;
        }

        // Prisiminti paskutinį kiekį ir matavimo vienetą
        let defaultUnit = '1';
        let defaultAmount = '';
        if (type === 'meal') {
            defaultUnit = item.lastUnit || 'portion';
            defaultAmount = item.lastAmount || '1';
        } else {
            if (item.unit === 'vnt') defaultUnit = 'vnt';
            else if (item.unit === 'ml') defaultUnit = '1_ml';
            else defaultUnit = '1';

            if (item.lastUnit) defaultUnit = item.lastUnit;
            if (item.lastAmount) defaultAmount = item.lastAmount;
            else if (defaultUnit === 'vnt') defaultAmount = '1';
        }

        unitSelect.value = defaultUnit;
        weightInput.value = defaultAmount;
        this.renderConsumeQuickChips(defaultUnit);

        const calculateLive = () => {
            const amount = parseFloat((weightInput.value || '').replace(',', '.')) || 0;
            const unitVal = unitSelect.value;
            const res = this.computeConsumePreview(item, type, amount, unitVal);

            document.getElementById('consumeCalcKcal').innerText = Math.round(res.kcal);
            const macrosEl = document.getElementById('consumeCalcMacros');
            if (macrosEl) {
                macrosEl.innerText = `B: ${res.protein.toFixed(1)}g · R: ${res.fat.toFixed(1)}g · A: ${res.carbs.toFixed(1)}g · S: ${res.fiber.toFixed(1)}g`;
            }
        };

        weightInput.oninput = calculateLive;
        unitSelect.onchange = () => {
            this.renderConsumeQuickChips(unitSelect.value);
            calculateLive();
        };

        calculateLive();
        this.showModal('consumeModal');
        setTimeout(() => {
            weightInput.focus();
            weightInput.select();
        }, 80);
    },

    logItemToActiveDay(sourceItem, type, amount, unitVal, mealSlot) {
        const res = this.computeConsumePreview(sourceItem, type, amount, unitVal);
        if (res.ratio <= 0) return null;

        const displayAmountStr = this.formatUnitLabel(amount, unitVal, res.weightInGrams, sourceItem, type);

        const consumed = {
            id: Date.now() + Math.floor(Math.random() * 1000),
            timestamp: new Date().toLocaleTimeString('lt-LT', { hour: '2-digit', minute: '2-digit' }),
            mealType: mealSlot || this.getDefaultMealSlot(),
            sourceId: sourceItem.id,
            type: type,
            name: sourceItem.name,
            weight: res.weightInGrams,
            rawAmount: amount,
            rawUnit: unitVal,
            displayAmount: displayAmountStr,
            kcal: res.kcal,
            protein: res.protein,
            fat: res.fat,
            carbs: res.carbs,
            fiber: res.fiber
        };

        // Atnaujinti naudojimo statistiką ir paskutinį kiekį
        sourceItem.useCount = (sourceItem.useCount || 0) + 1;
        sourceItem.lastUsed = Date.now();
        sourceItem.lastAmount = amount;
        sourceItem.lastUnit = unitVal;

        const dayRec = this.getActiveDayRecord(true);
        if (!dayRec.items) dayRec.items = [];
        dayRec.items.push(consumed);
        this.recalculateDayTotals(dayRec);

        this.saveData();
        this.updateSummaryUI();
        this.renderTodayMeals();
        this.renderFoodsList(document.getElementById('foodSearch')?.value || '');
        this.renderMealsList(document.getElementById('mealSearch')?.value || '');
        return consumed;
    },

    instantConsume(id, type) {
        const sourceItem = type === 'food'
            ? this.data.foods.find(f => f.id === id)
            : this.data.meals.find(m => m.id === id);
        if (!sourceItem) return;

        const amount = sourceItem.lastAmount || (type === 'meal' ? 1 : (sourceItem.unit === 'vnt' ? 1 : 100));
        const unitVal = sourceItem.lastUnit || (type === 'meal' ? 'portion' : (sourceItem.unit === 'vnt' ? 'vnt' : sourceItem.unit === 'ml' ? '1_ml' : '1'));
        const slot = this.getSelectedMealSlot('quickAddMealSlotPills');

        const added = this.logItemToActiveDay(sourceItem, type, amount, unitVal, slot);
        if (added) {
            this.showToast(`Pridėta: ${added.name} (+${Math.round(added.kcal)} kcal)`);
        }
    },

    setupConsumeForm() {
        const form = document.getElementById('consumeForm');
        form.addEventListener('submit', (e) => {
            e.preventDefault();

            const id = parseInt(document.getElementById('consumeItemId').value, 10);
            const type = document.getElementById('consumeItemType').value;
            const amount = parseFloat((document.getElementById('consumeWeight').value || '').replace(',', '.'));
            const unitVal = document.getElementById('consumeUnit').value;
            const mealSlot = this.getSelectedMealSlot('consumeMealSlotPills');

            if (!amount || amount <= 0) return;

            const sourceItem = type === 'food'
                ? this.data.foods.find(f => f.id === id)
                : this.data.meals.find(m => m.id === id);
            if (!sourceItem) return;

            const added = this.logItemToActiveDay(sourceItem, type, amount, unitVal, mealSlot);
            this.closeModal('consumeModal');

            if (added) {
                this.showToast(`Pridėta: ${added.name} (+${Math.round(added.kcal)} kcal)`);
            }
        });
    },

    // --- JAU SUVESTO ĮRAŠO REDAGAVIMAS ---
    openEditConsumedModal(itemId) {
        const dayRec = this.getActiveDayRecord(false);
        if (!dayRec || !dayRec.items) return;
        const item = dayRec.items.find(i => i.id === itemId);
        if (!item) return;

        document.getElementById('editConsumedId').value = item.id;
        document.getElementById('editConsumedName').value = item.name || '';
        this.selectMealSlot('editMealSlotPills', this.inferMealSlot(item));

        document.getElementById('editConsumedKcal').value = Math.round(item.kcal || 0);
        document.getElementById('editConsumedProtein').value = Math.round((item.protein || 0) * 10) / 10;
        document.getElementById('editConsumedFat').value = Math.round((item.fat || 0) * 10) / 10;
        document.getElementById('editConsumedCarbs').value = Math.round((item.carbs || 0) * 10) / 10;
        document.getElementById('editConsumedFiber').value = Math.round((item.fiber || 0) * 10) / 10;

        // Proporcinis skaičiavimas jei yra kiekis
        const scaleGroup = document.getElementById('editScaleGroup');
        const amountInput = document.getElementById('editConsumedAmount');
        const unitLabel = document.getElementById('editScaleUnitLabel');

        let baseAmount = item.rawAmount || item.weight || 0;
        let baseUnitText = 'g';
        if (item.rawUnit === 'vnt') baseUnitText = 'vnt';
        else if (item.rawUnit === 'portion') baseUnitText = 'porc.';
        else if (item.rawUnit === '1_ml') baseUnitText = 'ml';

        if (baseAmount > 0 && item.kcal > 0) {
            this.editingConsumedBase = {
                amount: baseAmount,
                unitText: baseUnitText,
                rawUnit: item.rawUnit || '1',
                kcal: item.kcal,
                protein: item.protein || 0,
                fat: item.fat || 0,
                carbs: item.carbs || 0,
                fiber: item.fiber || 0
            };
            scaleGroup.style.display = 'block';
            unitLabel.innerText = baseUnitText;
            amountInput.value = Math.round(baseAmount * 10) / 10;
        } else {
            this.editingConsumedBase = null;
            scaleGroup.style.display = 'none';
        }

        this.showModal('editConsumedModal');
    },

    onEditConsumedAmountInput() {
        if (!this.editingConsumedBase) return;
        const newAmt = parseFloat((document.getElementById('editConsumedAmount').value || '').replace(',', '.'));
        if (!newAmt || newAmt <= 0) return;
        const factor = newAmt / this.editingConsumedBase.amount;

        document.getElementById('editConsumedKcal').value = Math.round(this.editingConsumedBase.kcal * factor);
        document.getElementById('editConsumedProtein').value = Math.round(this.editingConsumedBase.protein * factor * 10) / 10;
        document.getElementById('editConsumedFat').value = Math.round(this.editingConsumedBase.fat * factor * 10) / 10;
        document.getElementById('editConsumedCarbs').value = Math.round(this.editingConsumedBase.carbs * factor * 10) / 10;
        document.getElementById('editConsumedFiber').value = Math.round(this.editingConsumedBase.fiber * factor * 10) / 10;
    },

    setupEditConsumedForm() {
        const form = document.getElementById('editConsumedForm');
        if (!form) return;

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const id = parseInt(document.getElementById('editConsumedId').value, 10);
            const dayRec = this.getActiveDayRecord(false);
            if (!dayRec || !dayRec.items) return;

            const item = dayRec.items.find(i => i.id === id);
            if (!item) return;

            item.name = document.getElementById('editConsumedName').value.trim() || item.name;
            item.mealType = this.getSelectedMealSlot('editMealSlotPills');
            item.kcal = parseFloat(document.getElementById('editConsumedKcal').value) || 0;
            item.protein = parseFloat((document.getElementById('editConsumedProtein').value || '0').replace(',', '.')) || 0;
            item.fat = parseFloat((document.getElementById('editConsumedFat').value || '0').replace(',', '.')) || 0;
            item.carbs = parseFloat((document.getElementById('editConsumedCarbs').value || '0').replace(',', '.')) || 0;
            item.fiber = parseFloat((document.getElementById('editConsumedFiber').value || '0').replace(',', '.')) || 0;

            if (this.editingConsumedBase) {
                const newAmt = parseFloat((document.getElementById('editConsumedAmount').value || '').replace(',', '.'));
                if (newAmt && newAmt > 0) {
                    const factor = newAmt / this.editingConsumedBase.amount;
                    item.rawAmount = newAmt;
                    if (item.weight) item.weight = item.weight * factor;
                    item.displayAmount = `${newAmt} ${this.editingConsumedBase.unitText}`;
                }
            }

            this.recalculateDayTotals(dayRec);
            this.saveData();
            this.updateSummaryUI();
            this.renderTodayMeals();
            this.closeModal('editConsumedModal');
            this.showToast('Įrašas atnaujintas!');
        });
    },

    // --- DIENOS VALGIŲ ATVAIZDAVIMAS (SUGRUPUOTA PAGAL VALGIUS) ---
    renderTodayMeals() {
        const container = document.getElementById('todayMealsContainer');
        if (!container) return;

        const dayRec = this.getActiveDayRecord(false);
        const items = dayRec && dayRec.items ? dayRec.items : [];

        const countTag = document.getElementById('todayMealsCountTag');
        if (countTag) countTag.innerText = items.length;

        const grouped = { breakfast: [], lunch: [], dinner: [], snack: [] };
        items.forEach(item => {
            const slot = this.inferMealSlot(item);
            grouped[slot].push(item);
        });

        container.innerHTML = this.mealSlotsMeta.map(slotMeta => {
            const slotItems = grouped[slotMeta.key];
            const slotKcal = Math.round(slotItems.reduce((s, i) => s + (i.kcal || 0), 0));

            const itemsHtml = slotItems.length > 0
                ? `<ul class="meal-slot-items">
                    ${slotItems.map(item => `
                        <li class="consumed-item-row">
                            <div class="consumed-item-main" onclick="app.openEditConsumedModal(${item.id})">
                                <div class="consumed-item-name">${this.escapeHtml(item.name)}</div>
                                <div class="consumed-item-meta">
                                    ${this.escapeHtml(item.displayAmount || Math.round(item.weight || 0) + 'g')} · B:${Math.round((item.protein || 0) * 10) / 10} R:${Math.round((item.fat || 0) * 10) / 10} A:${Math.round((item.carbs || 0) * 10) / 10} S:${Math.round((item.fiber || 0) * 10) / 10}
                                </div>
                            </div>
                            <div class="consumed-item-right">
                                <div style="font-weight: 600; font-size: 13px; color: var(--primary); margin-right: 2px;">${Math.round(item.kcal || 0)}</div>
                                <button class="icon-btn" style="padding: 4px;" onclick="app.openEditConsumedModal(${item.id})" title="Redaguoti">
                                    <span class="material-icons-round" style="font-size: 17px;">edit</span>
                                </button>
                                <button class="icon-btn" style="padding: 4px;" onclick="app.deleteConsumedItem(${item.id})" title="Pašalinti">
                                    <span class="material-icons-round" style="color: var(--danger); font-size: 17px;">close</span>
                                </button>
                            </div>
                        </li>
                    `).join('')}
                </ul>`
                : '';

            return `
                <div class="meal-slot-block">
                    <div class="meal-slot-header">
                        <div class="meal-slot-title">
                            <span class="material-icons-round">${slotMeta.icon}</span>
                            <span>${slotMeta.label}</span>
                            <span class="meal-slot-kcal">${slotKcal > 0 ? `· ${slotKcal} kcal` : ''}</span>
                        </div>
                        <button class="meal-slot-add-btn" onclick="app.openQuickAddModal('${slotMeta.key}')" title="Pridėti į ${slotMeta.label.toLowerCase()}">
                            <span class="material-icons-round" style="font-size: 16px;">add</span>
                        </button>
                    </div>
                    ${itemsHtml}
                </div>
            `;
        }).join('');
    },

    findPreviousDayWithItems(beforeDateStr) {
        const candidates = [...this.data.history]
            .filter(h => h.date < beforeDateStr && h.items && h.items.length > 0)
            .sort((a, b) => b.date.localeCompare(a.date));
        return candidates[0] || null;
    },

    repeatYesterdayMeals() {
        const selDate = this.selectedDate || this.data.consumedToday.date;
        const prevDay = this.findPreviousDayWithItems(selDate);
        if (!prevDay) {
            return this.showToast('Nerasta ankstesnės dienos valgių kopijavimui.', 'info');
        }

        if (!confirm(`Pakartoti ${prevDay.items.length} valgių iš ${prevDay.date} į pasirinktą dieną?`)) return;

        const targetDay = this.getActiveDayRecord(true);
        if (!targetDay.items) targetDay.items = [];

        const nowTime = new Date().toLocaleTimeString('lt-LT', { hour: '2-digit', minute: '2-digit' });
        prevDay.items.forEach((it, idx) => {
            targetDay.items.push({
                ...it,
                id: Date.now() + idx + Math.floor(Math.random() * 1000),
                timestamp: it.timestamp || nowTime,
                mealType: this.inferMealSlot(it)
            });
        });

        this.recalculateDayTotals(targetDay);
        this.saveData();
        this.updateSummaryUI();
        this.renderTodayMeals();
        this.showToast(`Nukopijuota ${prevDay.items.length} valgių!`);
    },

    // --- ISTORIJA IR PROGRESAS ---
    setHistoryTab(tab) {
        this.historyTab = tab;
        document.getElementById('tab-btn-weight').classList.toggle('active', tab === 'weight');
        document.getElementById('tab-btn-macros').classList.toggle('active', tab === 'macros');

        document.getElementById('history-weight-panel').classList.toggle('hidden', tab !== 'weight');
        document.getElementById('history-macros-panel').classList.toggle('hidden', tab !== 'macros');

        // Perpiešti aktyvaus tabo grafiką teisingais matmenimis
        this.renderHistory(false);
    },

    setHistoryTimeframe(days) {
        this.historyTimeframe = days;
        document.querySelectorAll('.timeframe-btn').forEach(btn => btn.classList.remove('active'));
        const activeBtn = document.getElementById(`tf-${days}`);
        if (activeBtn) activeBtn.classList.add('active');
        this.renderHistory(true);
    },

    openWeightModal() {
        const input = document.getElementById('historyWeightInput');
        if (input && this.data.profile.weight) {
            input.placeholder = String(this.data.profile.weight);
        }
        this.showModal('weightLogModal');
        setTimeout(() => document.getElementById('historyWeightInput').focus(), 100);
    },

    saveWeightHistory() {
        const input = document.getElementById('historyWeightInput');
        const weight = parseFloat((input.value || '').replace(',', '.'));
        if (!weight || weight < 30 || weight > 300) return this.showToast('Įveskite teisingą svorį!', 'error');

        const oldWeight = this.data.profile.weight || 0;
        const diff = oldWeight > 0 ? weight - oldWeight : 0;

        this.data.profile.weight = weight;
        this.data.consumedToday.weight = weight;
        this.data.consumedToday.weightLogged = true;

        this.saveData();
        this.updateProfileUI();
        this.calculateDailyNeeds();
        this.renderHistory(false);

        input.value = '';

        const msgDiv = document.getElementById('weightDiffMessage');
        if (msgDiv) {
            msgDiv.style.display = 'block';
            if (Math.abs(diff) < 0.05) {
                msgDiv.innerHTML = '<span style="color: var(--text-muted)">Išsaugota (nepakito)</span>';
            } else if (diff < 0) {
                msgDiv.innerHTML = `<span style="color: var(--success); font-weight: bold;">Išsaugota! ${diff.toFixed(1)} kg</span>`;
            } else {
                msgDiv.innerHTML = `<span style="color: var(--danger); font-weight: bold;">Išsaugota! +${diff.toFixed(1)} kg</span>`;
            }

            setTimeout(() => {
                msgDiv.style.display = 'none';
                this.closeModal('weightLogModal');
            }, 1100);
        } else {
            this.closeModal('weightLogModal');
        }
        this.showToast(`Svoris užfiksuotas: ${weight.toFixed(1)} kg`);
    },

    getCombinedDaysForProgress() {
        const all = [...(this.data.history || [])];
        const today = this.data.consumedToday;
        if (today && ((today.totalKcal || 0) > 0 || today.weightLogged || (today.weight || 0) > 0)) {
            all.push({
                ...today,
                tdee: this.data.profile.tdee || 0,
                weight: today.weight || this.data.profile.weight || 0
            });
        }
        return all.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    },

    renderMacroProgress(periodData) {
        const p = this.data.profile;
        const targetP = p.macros?.protein || 100;
        const targetF = p.macros?.fat || 60;
        const targetC = p.macros?.carbs || 200;
        const targetFib = p.macros?.fiber || 25;

        let sumP = 0, sumF = 0, sumC = 0, sumFib = 0;
        const len = periodData ? periodData.length : 0;

        if (len > 0) {
            periodData.forEach(d => {
                sumP += (d.totalProtein || 0);
                sumF += (d.totalFat || 0);
                sumC += (d.totalCarbs || 0);
                sumFib += (d.totalFiber || 0);
            });
        }

        const avgP = len ? sumP / len : 0;
        const avgF = len ? sumF / len : 0;
        const avgC = len ? sumC / len : 0;
        const avgFib = len ? sumFib / len : 0;

        const setEl = (id, val) => { const e = document.getElementById(id); if (e) e.innerText = Math.round(val); };
        setEl('avgProtein', avgP); setEl('targetProtein', targetP);
        setEl('avgFat', avgF); setEl('targetFat', targetF);
        setEl('avgCarbs', avgC); setEl('targetCarbs', targetC);
        setEl('avgFiber', avgFib); setEl('targetFiber', targetFib);

        const setBar = (id, val, target) => {
            const e = document.getElementById(id);
            if (e) {
                const percent = target > 0 ? Math.min(100, (val / target) * 100) : 0;
                e.style.width = `${percent}%`;
            }
        };
        setBar('avgProteinBar', avgP, targetP);
        setBar('avgFatBar', avgF, targetF);
        setBar('avgCarbsBar', avgC, targetC);
        setBar('avgFiberBar', avgFib, targetFib);
    },

    renderHistory(triggerAi = true) {
        // Atnaujinti VISAS laikotarpio etiketes (7 d. / 14 d. / 30 d.)
        document.querySelectorAll('.history-period-text').forEach(el => {
            el.innerText = `${this.historyTimeframe} d.`;
        });

        const allDays = this.getCombinedDaysForProgress();
        const nutritionDaysAll = allDays.filter(d => (d.totalKcal || 0) > 0);
        const nutritionPeriod = nutritionDaysAll.slice(-this.historyTimeframe);
        const weightDaysAll = allDays.filter(d => d.weight && d.weight > 0);
        const weightPeriod = weightDaysAll.slice(-this.historyTimeframe);

        // Svorio suvestinė
        let startWeight = weightDaysAll.length > 0 ? weightDaysAll[0].weight : (this.data.profile.weight || 0);
        const currentWeight = this.data.profile.weight || (weightDaysAll.length > 0 ? weightDaysAll[weightDaysAll.length - 1].weight : 0);
        const weightChange = currentWeight - startWeight;

        const startWeightDisp = document.getElementById('startWeightDisplay');
        const currWeightDisp = document.getElementById('currentWeightDisplay');
        const weightChangeDisp = document.getElementById('weightChangeDisplay');

        if (startWeightDisp) startWeightDisp.innerText = startWeight ? startWeight.toFixed(1) : '0';
        if (currWeightDisp) currWeightDisp.innerText = currentWeight ? currentWeight.toFixed(1) : '0';
        if (weightChangeDisp) {
            weightChangeDisp.innerText = Math.abs(weightChange) < 0.05 ? '0.0' : (weightChange > 0 ? '+' : '') + weightChange.toFixed(1);
            if (Math.abs(weightChange) < 0.05) {
                weightChangeDisp.style.color = 'var(--text-muted)';
            } else {
                const userGoalToGain = (this.data.profile.goal || 0) > 0;
                weightChangeDisp.style.color = ((weightChange < 0 && !userGoalToGain) || (weightChange > 0 && userGoalToGain))
                    ? 'var(--success)'
                    : 'var(--danger)';
            }
        }

        // Mitybos statistika
        const avgKcalEl = document.getElementById('avg7dKcal');
        const avgDiffEl = document.getElementById('avg7dDiff');
        const weeklyBal = document.getElementById('weeklyBalance');
        const fatProjText = document.getElementById('fatProjectionText');

        if (nutritionPeriod.length === 0) {
            if (avgKcalEl) avgKcalEl.innerText = '0';
            if (avgDiffEl) { avgDiffEl.innerText = '0'; avgDiffEl.style.color = 'var(--text-muted)'; }
            if (weeklyBal) { weeklyBal.innerText = '0 kcal'; weeklyBal.style.color = 'var(--text-main)'; }
            if (fatProjText) { fatProjText.innerText = 'Nėra duomenų prognozei'; fatProjText.style.color = 'var(--text-muted)'; }
            this.renderMacroProgress([]);
            this.renderCaloriesChart([]);
            this.renderHistoryChart(weightPeriod);
            this.updateConsistencyUI(0, 0);
            if (triggerAi) this.analyzeWeeklyInsights([]);
            return;
        }

        let sumKcal = 0;
        let sumTarget = 0;
        let periodBalanceKcal = 0;
        let greenDays = 0;

        nutritionPeriod.forEach(r => {
            const eaten = r.totalKcal || 0;
            const target = r.tdee || this.data.profile.tdee || 0;
            const maintenanceTDEE = target - (this.data.profile.goal || 0);

            sumKcal += eaten;
            sumTarget += target;
            periodBalanceKcal += (maintenanceTDEE - eaten);

            if (target > 0 && eaten <= target + 50) {
                greenDays++;
            }
        });

        const avgKcal = Math.round(sumKcal / nutritionPeriod.length);
        const avgTarget = Math.round(sumTarget / nutritionPeriod.length);
        const avgDiff = avgKcal - avgTarget;

        if (avgKcalEl) avgKcalEl.innerText = avgKcal;
        if (avgDiffEl) {
            avgDiffEl.innerText = avgDiff > 0 ? `+${avgDiff}` : `${avgDiff}`;
            avgDiffEl.style.color = avgDiff <= 50 ? 'var(--success)' : 'var(--danger)';
        }

        if (weeklyBal) {
            const roundedBal = Math.round(periodBalanceKcal);
            if (roundedBal >= 0) {
                weeklyBal.innerText = `-${roundedBal} kcal deficitas`;
                weeklyBal.style.color = 'var(--success)';
            } else {
                weeklyBal.innerText = `+${Math.abs(roundedBal)} kcal perteklius`;
                weeklyBal.style.color = 'var(--danger)';
            }
        }

        if (fatProjText) {
            const fatLossKg = periodBalanceKcal / 7700;
            if (fatLossKg >= 0) {
                fatProjText.innerText = `Teorinis riebalų pokytis: -${fatLossKg.toFixed(2)} kg`;
                fatProjText.style.color = 'var(--success)';
            } else {
                fatProjText.innerText = `Teorinis riebalų pokytis: +${Math.abs(fatLossKg).toFixed(2)} kg`;
                fatProjText.style.color = 'var(--danger)';
            }
        }

        this.updateConsistencyUI(greenDays, nutritionPeriod.length);
        this.renderMacroProgress(nutritionPeriod);
        this.renderCaloriesChart(nutritionPeriod);
        this.renderHistoryChart(weightPeriod);

        if (triggerAi) {
            this.analyzeWeeklyInsights(nutritionPeriod);
        }
    },

    updateConsistencyUI(greenDays, totalDays) {
        const pct = totalDays > 0 ? Math.round((greenDays / totalDays) * 100) : 0;
        const pctEl = document.getElementById('consistencyPercent');
        const daysEl = document.getElementById('consistencyDays');
        const ringEl = document.getElementById('consistencyRing');

        if (pctEl) pctEl.innerText = `${pct}%`;
        if (daysEl) daysEl.innerText = `${greenDays} iš ${totalDays} dienų`;
        if (ringEl) {
            ringEl.style.background = `conic-gradient(var(--success) ${pct}%, rgba(255,255,255,0.1) 0%)`;
        }
    },

    renderCaloriesChart(periodData) {
        if (!window.Chart) return;
        const ctx = document.getElementById('caloriesChart');
        if (!ctx) return;

        if (this.caloriesChartInstance) {
            this.caloriesChartInstance.destroy();
            this.caloriesChartInstance = null;
        }

        if (!periodData || periodData.length === 0) return;

        const labels = periodData.map(r => r.date ? r.date.substring(5) : '');
        const kcalData = periodData.map(r => Math.round(r.totalKcal || 0));
        const targetData = periodData.map(r => Math.round(r.tdee || this.data.profile.tdee || 0));
        const barColors = periodData.map((r, idx) => {
            const target = targetData[idx];
            return (target > 0 && kcalData[idx] > target + 50)
                ? 'rgba(248, 81, 73, 0.78)'
                : 'rgba(88, 166, 255, 0.78)';
        });

        this.caloriesChartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        type: 'bar',
                        label: 'Suvartota (kcal)',
                        data: kcalData,
                        backgroundColor: barColors,
                        borderRadius: 6,
                        maxBarThickness: 28
                    },
                    {
                        type: 'line',
                        label: 'Norma',
                        data: targetData,
                        borderColor: '#3fb950',
                        borderWidth: 2,
                        borderDash: [5, 4],
                        pointRadius: 0,
                        fill: false,
                        tension: 0.2
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        position: 'top',
                        labels: {
                            color: '#8b949e',
                            font: { size: 10, family: "'Outfit', sans-serif" },
                            boxWidth: 12,
                            padding: 8
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: { color: '#8b949e', font: { size: 10, family: "'Outfit', sans-serif" } },
                        grid: { display: false }
                    },
                    y: {
                        beginAtZero: true,
                        ticks: { color: '#8b949e', font: { size: 10, family: "'Outfit', sans-serif" } },
                        grid: { color: 'rgba(255,255,255,0.04)' }
                    }
                }
            }
        });
    },

    renderHistoryChart(periodData) {
        if (!window.Chart) return;
        const ctx = document.getElementById('historyChart');
        if (!ctx) return;

        if (this.chartInstance) {
            this.chartInstance.destroy();
            this.chartInstance = null;
        }

        if (!periodData || periodData.length === 0) return;

        const labels = periodData.map(r => r.date ? r.date.substring(5) : '');
        const weightData = periodData.map(r => r.weight || null);

        const trendData = [];
        let validWeightsArray = [];
        for (let i = 0; i < weightData.length; i++) {
            if (weightData[i] !== null) validWeightsArray.push(weightData[i]);
            if (validWeightsArray.length === 0) {
                trendData.push(null);
            } else {
                const slice = validWeightsArray.slice(-3);
                const avg = slice.reduce((a, b) => a + b, 0) / slice.length;
                trendData.push(Number(avg.toFixed(2)));
            }
        }

        const validWeights = weightData.filter(w => w !== null && w > 0);
        let minWeight = Math.min(...validWeights) - 1.5;
        let maxWeight = Math.max(...validWeights) + 1.5;

        if (!isFinite(minWeight) || !isFinite(maxWeight)) {
            minWeight = 50;
            maxWeight = 100;
        }

        this.chartInstance = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Svoris (kg)',
                        data: weightData,
                        borderColor: '#a371f7',
                        backgroundColor: '#a371f7',
                        tension: 0.35,
                        pointRadius: 5,
                        pointHoverRadius: 7,
                        pointBackgroundColor: '#a371f7',
                        pointBorderColor: '#ffffff',
                        pointBorderWidth: 1.5,
                        borderWidth: 3,
                        spanGaps: true
                    },
                    {
                        label: 'Tendencija',
                        data: trendData,
                        borderColor: 'rgba(163, 113, 247, 0.4)',
                        backgroundColor: 'transparent',
                        tension: 0.5,
                        pointRadius: 0,
                        borderWidth: 2,
                        borderDash: [5, 5],
                        spanGaps: true
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        position: 'top',
                        labels: {
                            color: '#8b949e',
                            font: { size: 10, family: "'Outfit', sans-serif" },
                            boxWidth: 12,
                            padding: 10
                        }
                    }
                },
                scales: {
                    x: {
                        ticks: { color: '#8b949e', font: { size: 10, family: "'Outfit', sans-serif" } },
                        grid: { color: 'rgba(255,255,255,0.03)' }
                    },
                    y: {
                        display: true,
                        position: 'left',
                        min: minWeight,
                        max: maxWeight,
                        ticks: { color: '#a371f7', font: { size: 10, family: "'Outfit', sans-serif" }, stepSize: 0.5 },
                        grid: { color: 'rgba(255,255,255,0.03)' }
                    }
                }
            }
        });
    },

    // --- AI VALGIŲ LAIKO IR PASISKIRSTYMO ANALIZĖS PAGALBINĖS FUNKCIJOS ---
    summarizeDayByMealSlots(dayData) {
        const slotLabels = {
            breakfast: 'Pusryčiai',
            lunch: 'Pietūs',
            dinner: 'Vakarienė',
            snack: 'Užkandžiai'
        };
        const grouped = {
            Pusryčiai: { kcal: 0, b: 0, r: 0, a: 0, s: 0, patiekalai: [] },
            Pietūs: { kcal: 0, b: 0, r: 0, a: 0, s: 0, patiekalai: [] },
            Vakarienė: { kcal: 0, b: 0, r: 0, a: 0, s: 0, patiekalai: [] },
            Užkandžiai: { kcal: 0, b: 0, r: 0, a: 0, s: 0, patiekalai: [] }
        };

        const items = dayData?.items || [];
        items.forEach(m => {
            const slotKey = this.inferMealSlot(m);
            const label = slotLabels[slotKey] || 'Užkandžiai';
            const g = grouped[label];
            const kcal = Math.round(m.kcal || 0);
            const b = Math.round((m.protein || 0) * 10) / 10;
            const r = Math.round((m.fat || 0) * 10) / 10;
            const a = Math.round((m.carbs || 0) * 10) / 10;
            const s = Math.round((m.fiber || 0) * 10) / 10;

            g.kcal += kcal;
            g.b += b;
            g.r += r;
            g.a += a;
            g.s += s;
            g.patiekalai.push(`${m.timestamp ? m.timestamp + ' ' : ''}${m.name || 'Nežinoma'} (${m.displayAmount || ''}, ${kcal} kcal, B:${b} R:${r} A:${a} S:${s})`);
        });

        const totalKcal = Math.max(1, Math.round(dayData?.totalKcal || Object.values(grouped).reduce((sum, g) => sum + g.kcal, 0)));
        const formatted = {};
        Object.entries(grouped).forEach(([label, g]) => {
            if (g.patiekalai.length > 0) {
                formatted[label] = {
                    kcal: Math.round(g.kcal),
                    dienos_dalis_proc: Math.round((g.kcal / totalKcal) * 100),
                    B: Math.round(g.b),
                    R: Math.round(g.r),
                    A: Math.round(g.a),
                    S: Math.round(g.s * 10) / 10,
                    patiekalai: g.patiekalai
                };
            } else {
                formatted[label] = 'Nevalgyta';
            }
        });
        return formatted;
    },

    summarizePeriodMealPatterns(periodData) {
        const totals = { breakfast: 0, lunch: 0, dinner: 0, snack: 0 };
        let allKcal = 0;
        let daysWithItems = 0;
        let skippedBreakfastDays = 0;
        let heavySnackDays = 0;
        let heavyDinnerDays = 0;

        (periodData || []).forEach(day => {
            const items = day.items || [];
            if (items.length === 0) return;
            daysWithItems++;

            const daySlots = { breakfast: 0, lunch: 0, dinner: 0, snack: 0 };
            items.forEach(it => {
                const slot = this.inferMealSlot(it);
                daySlots[slot] += (it.kcal || 0);
            });

            const dayTotal = daySlots.breakfast + daySlots.lunch + daySlots.dinner + daySlots.snack;
            if (dayTotal <= 0) return;

            allKcal += dayTotal;
            totals.breakfast += daySlots.breakfast;
            totals.lunch += daySlots.lunch;
            totals.dinner += daySlots.dinner;
            totals.snack += daySlots.snack;

            if (daySlots.breakfast === 0) skippedBreakfastDays++;
            if (daySlots.snack / dayTotal >= 0.25) heavySnackDays++;
            if (daySlots.dinner / dayTotal >= 0.40) heavyDinnerDays++;
        });

        const pct = (val) => allKcal > 0 ? Math.round((val / allKcal) * 100) : 0;
        return {
            dienu_su_detaliais_valgiais: daysWithItems,
            kaloriju_pasiskirstymas_proc: {
                Pusryčiai: pct(totals.breakfast),
                Pietūs: pct(totals.lunch),
                Vakarienė: pct(totals.dinner),
                Užkandžiai: pct(totals.snack)
            },
            dienu_be_pusryciu: skippedBreakfastDays,
            dienu_kai_uzkandziai_virs_25_proc: heavySnackDays,
            dienu_kai_vakariene_virs_40_proc: heavyDinnerDays
        };
    },

    refreshAiInsights() {
        this.lastInsightsKey = null;
        const allDays = this.getCombinedDaysForProgress().filter(d => (d.totalKcal || 0) > 0);
        this.analyzeWeeklyInsights(allDays.slice(-this.historyTimeframe));
    },

    async analyzeWeeklyInsights(periodData) {
        const msgEl = document.getElementById('aiCoachMessage');
        if (!msgEl) return;

        if (!periodData || periodData.length < 1) {
            msgEl.innerText = 'Trūksta duomenų analizei. Pridėkite šiandienos suvalgytą maistą.';
            return;
        }

        const p = this.data.profile;
        const hasApiKey = p.geminiApiKey && p.geminiApiKey.trim().length > 5;

        if (!hasApiKey) {
            this.renderRuleBasedWeeklyInsights(periodData);
            return;
        }

        const lastDay = periodData[periodData.length - 1];
        const cacheKey = `v2_${this.historyTimeframe}_${periodData.length}_${Math.round(lastDay.totalKcal || 0)}_${(lastDay.items || []).length}`;
        if (this.lastInsightsKey === cacheKey) return;
        this.lastInsightsKey = cacheKey;

        msgEl.innerHTML = `<span style="color:var(--primary); display:flex; align-items:center; gap:5px;"><span class="material-icons-round" style="animation: spin 2s linear infinite; font-size:16px;">sync</span> Analizuojama mityba ir valgymo laikai...</span>`;

        const patterns = this.summarizePeriodMealPatterns(periodData);
        const recentDetailedDays = periodData.slice(-5).map(d => ({
            data: d.date,
            suvartota_kcal: Math.round(d.totalKcal || 0),
            norma_kcal: Math.round(d.tdee || p.tdee || 0),
            baltymai: Math.round(d.totalProtein || 0),
            riebalai: Math.round(d.totalFat || 0),
            angliavandeniai: Math.round(d.totalCarbs || 0),
            skaidulos: Math.round(d.totalFiber || 0),
            svoris_kg: d.weight || 'Neregistruota',
            valgiai_pagal_metus: this.summarizeDayByMealSlots(d)
        }));

        const promptText = `Esate atidus, draugiškas ir sąžiningas mitybos patarėjas. Išanalizuokite vartotojo paskutinių ${this.historyTimeframe} d. mitybos duomenis – YPAČ atkreipdami dėmesį, KADA ir KĄ vartotojas valgo (Pusryčiai, Pietūs, Vakarienė, Užkandžiai). Vartotojas nesportuoja, todėl svarbiausia – kalorijų kontrolė, sotumas ir protingas valgymo laikas.

Vartotojo profilis:
- Ūgis: ${p.height} cm, Svoris: ${p.weight} kg, Lytis: ${p.gender === 'male' ? 'Vyras' : 'Moteris'}
- Tikslinė norma: ${p.tdee} kcal (B: ${p.macros.protein}g, R: ${p.macros.fat}g, A: ${p.macros.carbs}g, Skaidulos: ${p.macros.fiber}g)
- Pieno produktai vakare: ${p.avoidDairyInEvening ? 'Vartotojas nori VENGITI pieno produktų vakarienei' : 'Leidžiami'}

Bendri laikotarpio dėsningumai:
${JSON.stringify(patterns, null, 2)}

Paskutinių dienų detalūs valgiai pagal dienos metą:
${JSON.stringify(recentDetailedDays, null, 2)}

Užduotis:
Parašykite 1 trumpą, konkrečią ir draugišką žinutę (3-4 sakiniai, be pasisveikinimo).
1. Įvertinkite ne tik bendras kalorijas/baltymus/skaidulas, bet ir KADA kokį maistą valgo (pvz. ar užkandžiai ne per saldūs/kaloringi, ar vakarienė ne per sunki / vėlyva / su per daug angliavandenių ar pieno produktų jei jų vengia, ar nepraleidžiami pusryčiai).
2. Jei matote konkrečią klaidą (paminėkite konkretų produktą ar valgio metą), aiškiai ir švelniai pasakykite, ką pakeisti.
Grąžinkite TIK gryną tekstą lietuvių kalba, be jokio JSON ar Markdown.`;

        try {
            let responseText = await this.callGeminiAPI(promptText, null, null, false);
            responseText = responseText.replace(/^(?:\*\*Žinutė:\*\*|\*Žinutė:\*|Žinutė:|Zinute:)\s*/i, '').trim();
            msgEl.innerText = responseText;
        } catch (err) {
            console.error('AI įžvalgų klaida:', err);
            this.renderRuleBasedWeeklyInsights(periodData);
        }
    },

    renderRuleBasedWeeklyInsights(periodData) {
        const msgEl = document.getElementById('aiCoachMessage');
        if (!msgEl) return;

        if (!periodData || periodData.length < 1) {
            msgEl.innerText = 'Per mažai dienų analizei. Pridėkite šiandienos suvalgytą maistą.';
            return;
        }

        let totalP = 0, totalFib = 0, successfulDays = 0;
        const p = this.data.profile;

        periodData.forEach(d => {
            totalP += d.totalProtein || 0;
            totalFib += d.totalFiber || 0;
            const targetKcal = d.tdee || p.tdee || 0;
            if (targetKcal > 0 && (d.totalKcal || 0) <= targetKcal + 50) successfulDays++;
        });

        const len = periodData.length;
        const avgP = totalP / len;
        const avgFib = totalFib / len;
        const targetP = p.macros?.protein || 100;
        const targetFib = p.macros?.fiber || 25;
        const consistency = Math.round((successfulDays / len) * 100);
        const patterns = this.summarizePeriodMealPatterns(periodData);

        let message = '';
        if (consistency >= 80) {
            message += `Normos laikėtės ${consistency}% dienų – puiku! `;
        } else if (consistency >= 50) {
            message += `Normoje išbuvote ${consistency}% dienų. `;
        } else {
            message += `Šiuo laikotarpiu normą dažnai viršijote. `;
        }

        if (patterns.dienu_su_detaliais_valgiais > 0) {
            const snackPct = patterns.kaloriju_pasiskirstymas_proc.Užkandžiai;
            const dinnerPct = patterns.kaloriju_pasiskirstymas_proc.Vakarienė;
            if (snackPct >= 25) {
                message += `Užkandžiai sudaro net ${snackPct}% visų kalorijų – pabandykite dalį jų perkelti į sočius pagrindinius valgius. `;
            } else if (dinnerPct >= 42) {
                message += `Vakarienė sudaro ${dinnerPct}% dienos kalorijų – vakare geriau rinktis lengvesnį, baltymingą maistą, o daugiau suvalgyti pirmoje dienos pusėje. `;
            } else if (patterns.dienu_be_pusryciu >= Math.ceil(patterns.dienu_su_detaliais_valgiais * 0.6)) {
                message += `Dažnai praleidžiate pusryčius – jei vakare kyla didelis alkis, lengvi baltymingi pusryčiai gali padėti. `;
            }
        }

        if (avgP < targetP * 0.8) {
            message += `Trūksta baltymų (${Math.round(avgP)}g iš ${Math.round(targetP)}g). `;
        }
        if (avgFib < targetFib * 0.75) {
            message += `Skaidulų vidurkis žemokas (${Math.round(avgFib)}g iš ${Math.round(targetFib)}g) – pridėkite daržovių prie pietų ir vakarienės.`;
        }

        msgEl.innerText = message.trim();
    },

    async runTodayMealAudit() {
        const dayRec = this.getActiveDayRecord(false);
        const selDate = this.selectedDate || this.data.consumedToday.date;
        const modalTitle = document.querySelector('#deepAnalysisModal .modal-header h2');
        if (modalTitle) modalTitle.innerText = `Dienos valgių įvertinimas (${selDate})`;

        this.showModal('deepAnalysisModal');
        const contentEl = document.getElementById('deepAnalysisContent');
        if (!contentEl) return;

        const p = this.data.profile;
        const hasApiKey = p.geminiApiKey && p.geminiApiKey.trim().length > 5;

        if (!hasApiKey) {
            contentEl.innerHTML = '<div style="color:var(--text-muted); text-align:center;">Norėdami gauti AI dienos valgių įvertinimą, įveskite nemokamą Gemini API raktą Profilio skiltyje.</div>';
            return;
        }

        if (!dayRec || !dayRec.items || dayRec.items.length === 0) {
            contentEl.innerHTML = '<div style="color:var(--text-muted); text-align:center;">Šiai dienai dar nėra suvestų valgių. Pridėkite bent vieną valgį!</div>';
            return;
        }

        contentEl.innerHTML = `<div class="text-center" style="padding: 30px;"><span class="material-icons-round" style="animation: spin 2s linear infinite; font-size:32px; color:var(--primary); margin-bottom: 10px;">sync</span><br><div style="color:var(--text-muted);">AI tikrina jūsų dienos valgius ir jų laiką...</div></div>`;

        try {
            const mealBreakdown = this.summarizeDayByMealSlots(dayRec);
            const targetKcal = dayRec.tdee || p.tdee || 0;
            const remainingKcal = Math.round(targetKcal - (dayRec.totalKcal || 0));
            const currentHour = new Date().getHours();
            const isToday = selDate === this.data.consumedToday.date;

            const promptText = `Esate sąžiningas, draugiškas mitybos specialistas. Įvertinkite konkretų vartotojo dienos racioną pagal valgymo metus (Pusryčiai, Pietūs, Vakarienė, Užkandžiai) ir aiškiai pasakykite, jei kažką jis daro neteisingai.

Vartotojo duomenys:
- Lytis: ${p.gender === 'male' ? 'Vyras' : 'Moteris'}, Ūgis/Svoris: ${p.height} cm / ${p.weight} kg (vartotojas nesportuoja)
- Dienos norma: ${targetKcal} kcal (B: ${p.macros.protein}g, R: ${p.macros.fat}g, A: ${p.macros.carbs}g, Skaidulos: ${p.macros.fiber}g)
- Pieno produktai vakare: ${p.avoidDairyInEvening ? 'VENGIA (riboti vakarienei)' : 'Leidžia'}
- Data: ${selDate} ${isToday ? `(dabar yra ~${currentHour}:00 val., tad dalis dienos valgių dar gali būti ateityje)` : '(jau praėjusi diena)'}

Suvartota iš viso: ${Math.round(dayRec.totalKcal || 0)} kcal (liko: ${remainingKcal} kcal) | B: ${Math.round(dayRec.totalProtein || 0)}g, R: ${Math.round(dayRec.totalFat || 0)}g, A: ${Math.round(dayRec.totalCarbs || 0)}g, Skaidulos: ${Math.round((dayRec.totalFiber || 0) * 10) / 10}g.

Dienos valgiai pagal dienos metą:
${JSON.stringify(mealBreakdown, null, 2)}

Užduotis:
Pateikite trumpą, aiškų ir praktišką vertinimą:
1. <h3>Valgių vertinimas pagal dienos metą</h3> – trumpai aptarkite kiekvieną užpildytą valgį (Pusryčiai, Pietūs, Vakarienė, Užkandžiai): ar tinkamas maistas tam paros metui? (pvz. ar užkandžiai nėra per kaloringi / saldūs / be baltymų, ar vakarienė ne per sunki ar vėlyva, ar pusryčiuose/pietuose netrūksta baltymų ar skaidulų).
2. <h3>Ką vertėtų pataisyti</h3> – tiesiai, bet draugiškai nurodykite klaidas (jei jų yra), su konkrečiais pavyzdžiais iš šiandienos sąrašo (pvz. „Užkandžiui valgytas X turi daug cukraus/riebalų ir mažai sotumo – geriau pakeisti į Y“). Jei viskas puiku – pagirkite!
3. <h3>Patarimas ${isToday ? 'likusiai dienai' : 'ateičiai'}</h3> – 1–2 konkretūs pasiūlymai pagal likusias kalorijas, baltymus ir skaidulas.

Formatas: TIK grynas HTML (<h3>, <p>, <ul>, <li>, <strong>), jokio Markdown ar pasisveikinimo.`;

            let responseText = await this.callGeminiAPI(promptText, null, null, false);
            responseText = responseText.replace(/```html/gi, '').replace(/```/g, '').trim();
            contentEl.innerHTML = responseText;
        } catch (err) {
            console.error('Today audit error:', err);
            contentEl.innerHTML = `<div style="color:var(--danger); text-align:center;">Nepavyko įvertinti dienos.<br><small>${this.escapeHtml(err.message)}</small></div>`;
        }
    },

    async runDeepAnalysis() {
        const modalTitle = document.querySelector('#deepAnalysisModal .modal-header h2');
        if (modalTitle) modalTitle.innerText = `Gili Mitybos Analizė (${this.historyTimeframe} d.)`;

        this.showModal('deepAnalysisModal');
        const contentEl = document.getElementById('deepAnalysisContent');
        if (!contentEl) return;

        const p = this.data.profile;
        const hasApiKey = p.geminiApiKey && p.geminiApiKey.trim().length > 5;

        if (!hasApiKey) {
            contentEl.innerHTML = '<div style="color:var(--text-muted); text-align:center;">Norėdami naudotis gilia analizės funkcija, įveskite API raktą Profilio skiltyje.</div>';
            return;
        }

        contentEl.innerHTML = `<div class="text-center" style="padding: 30px;"><span class="material-icons-round" style="animation: spin 2s linear infinite; font-size:32px; color:var(--primary); margin-bottom: 10px;">sync</span><br><div style="color:var(--text-muted);">Atliekamas išsamus valgių ir laiko auditas (${this.historyTimeframe} d.)...</div></div>`;

        try {
            const allDays = this.getCombinedDaysForProgress().filter(d => d.items && d.items.length > 0);
            const recentDays = allDays.slice(-Math.min(this.historyTimeframe, 14));

            if (recentDays.length === 0) {
                contentEl.innerHTML = 'Nėra duomenų analizei. Pridėkite šiandien suvalgytą maistą.';
                return;
            }

            const patterns = this.summarizePeriodMealPatterns(recentDays);
            const historyLog = recentDays.map(dayData => ({
                data: dayData.date,
                suvartota_kcal: Math.round(dayData.totalKcal || 0),
                norma_kcal: Math.round(dayData.tdee || p.tdee || 0),
                baltymai_viso: Math.round(dayData.totalProtein || 0),
                riebalai_viso: Math.round(dayData.totalFat || 0),
                angliavandeniai_viso: Math.round(dayData.totalCarbs || 0),
                skaidulos_viso: Math.round((dayData.totalFiber || 0) * 10) / 10,
                svoris_kg: dayData.weight || 'Neregistruota',
                valgiai_pagal_metus: this.summarizeDayByMealSlots(dayData)
            }));

            const promptText = `Esate profesionalus, atidus ir sąžiningas mitybos analitikas. Atlikite išsamų mitybos auditą, YPAČ įvertindami KADA kokį maistą vartotojas valgo (Pusryčiai, Pietūs, Vakarienė, Užkandžiai). Vartotojas nesportuoja, todėl svarbiausia – tinkamas kalorijų paskirstymas per dieną, sotumas, baltymai ir skaidulos.

Vartotojo profilis:
- Tikslinė norma: ${p.tdee} kcal (B: ${p.macros.protein}g, R: ${p.macros.fat}g, A: ${p.macros.carbs}g, Skaidulos: ${p.macros.fiber}g)
- Lytis: ${p.gender === 'male' ? 'Vyras' : 'Moteris'}, Ūgis/Svoris: ${p.height} cm / ${p.weight} kg
- Pieno produktai vakare: ${p.avoidDairyInEvening ? 'Vartotojas stengiasi jų VENGITI vakarienei' : 'Leidžiami'}

Bendri laikotarpio dėsningumai:
${JSON.stringify(patterns, null, 2)}

Detali istorija pagal valgius:
${JSON.stringify(historyLog, null, 2)}

Struktūra (naudokite šias <h3> antraštes):
1. <h3>Valgymo ritmas ir kalorijų pasiskirstymas</h3> – įvertinkite Pusryčių, Pietų, Vakarienės ir Užkandžių proporcijas (%) bei valgymo laikus.
2. <h3>Ką darote neteisingai (įpročių klaidos)</h3> – tiesiai, aiškiai ir su konkrečiais produktais iš istorijos nurodykite klaidas (pvz. per kaloringi ar saldūs užkandžiai, per sunki / angliavandeninga ar vėlyva vakarienė, praleidžiami pusryčiai, pieno produktai vakare jei jų vengia, mažai daržovių).
3. <h3>Baltymai, skaidulos ir sotumas</h3> – kurių valgių metu labiausiai trūksta baltymų ar skaidulų.
4. <h3>Kas pavyksta puikiai</h3> – pagirkite už gerus įpročius.
5. <h3>3 konkretūs pakeitimai</h3> – labai praktiški pakaitalai (pvz. „Vietoje X užkandžiui rinkitės Y“).

Formatas: TIK grynas HTML (<h3>, <p>, <ul>, <li>, <strong>), be Markdown žymų ar pasisveikinimo.`;

            let responseText = await this.callGeminiAPI(promptText, null, null, false);
            responseText = responseText.replace(/```html/gi, '').replace(/```/g, '').trim();
            contentEl.innerHTML = responseText;
        } catch (err) {
            console.error('Deep analysis error:', err);
            contentEl.innerHTML = `<div style="color:var(--danger); text-align:center;">Nepavyko atlikti analizės.<br><small>${this.escapeHtml(err.message)}</small></div>`;
        }
    },

    // --- AI ASISTENTAS ---
    generateMealSuggestion() {
        const p = this.data.profile;
        if (!p || !p.weight) return this.showToast("Pirmiausia užpildykite profilį!", 'error');

        const dayRec = this.getActiveDayRecord(false) || { totalKcal: 0, totalProtein: 0, totalFat: 0, totalCarbs: 0, totalFiber: 0 };
        const remainingKcal = (p.tdee || 0) - (dayRec.totalKcal || 0);
        const hasApiKey = p.geminiApiKey && p.geminiApiKey.trim().length > 5;

        if (!hasApiKey) {
            document.getElementById('aiNoKeyWrapper').classList.remove('hidden');
            document.getElementById('aiActiveWrapper').classList.add('hidden');

            const remainingP = (p.macros.protein || 100) - (dayRec.totalProtein || 0);
            const remainingFib = (p.macros.fiber || 25) - (dayRec.totalFiber || 0);
            let suggestion = '';

            if (remainingKcal <= 0) {
                suggestion = '<b>Dienos norma jau užpildyta.</b><br>Jei norisi užkąsti – rinkitės vandenį, arbatą arba traškių daržovių (agurką, papriką).';
            } else if (remainingKcal < 220) {
                if (remainingP > 15) {
                    suggestion = `<b>Liko ~${Math.round(remainingKcal)} kcal, trūksta baltymų.</b><br>Pasiūlymas: <i>150g liesos varškės arba Skyr jogurto</i>.`;
                } else if (remainingFib > 6) {
                    suggestion = `<b>Liko ~${Math.round(remainingKcal)} kcal, verta pridėti skaidulų.</b><br>Pasiūlymas: <i>Obuolys su sauja uogų arba kriaušė</i>.`;
                } else {
                    suggestion = `<b>Liko ~${Math.round(remainingKcal)} kcal.</b><br>Tiktų lengvas vaisius arba nedidelis jogurtas.`;
                }
            } else {
                if (remainingP > 25) {
                    suggestion = `<b>Liko ~${Math.round(remainingKcal)} kcal, trūksta baltymų.</b><br>Pasiūlymas: <i>Vištienos ar tuno salotos, kiaušinių omletas su daržovėmis</i>.`;
                } else {
                    suggestion = `<b>Liko ~${Math.round(remainingKcal)} kcal.</b><br>Pasiūlymas: <i>Dubenėlis grikių ar avižų su daržovėmis/uogomis arba pilno grūdo sumuštinis</i>.`;
                }
            }

            document.getElementById('aiFallbackSuggestionText').innerHTML = suggestion;
        } else {
            document.getElementById('aiNoKeyWrapper').classList.add('hidden');
            document.getElementById('aiActiveWrapper').classList.remove('hidden');
            document.getElementById('aiResultCard').classList.add('hidden');
            document.getElementById('aiLoader').classList.add('hidden');
            document.getElementById('aiUserPrompt').value = '';

            document.getElementById('aiMealType').value = this.getDefaultMealSlot();
        }

        this.showModal('aiSuggestModal');
    },

    async callGeminiAPI(promptText, inlineData = null, onStatusUpdate = null, expectJson = true) {
        const apiKey = this.data.profile.geminiApiKey;
        if (!apiKey) throw new Error("Nerastas API raktas!");

        if (!this.detectedModels || this.detectedModels.length === 0) {
            try {
                const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
                const listRes = await fetch(listUrl);
                if (listRes.ok) {
                    const listData = await listRes.json();
                    if (listData && listData.models) {
                        const supportsGenerate = (m) => {
                            const methods = m.supportedGenerationMethods || m.supportedMethods || [];
                            return methods.includes('generateContent') || m.name.toLowerCase().includes('flash') || m.name.toLowerCase().includes('pro');
                        };
                        const order = ['gemini-3.5-flash', 'gemini-3.1-flash', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
                        let available = listData.models
                            .filter(supportsGenerate)
                            .map(m => m.name.replace('models/', ''));

                        available.sort((a, b) => {
                            const idxA = order.findIndex(o => a.toLowerCase().includes(o));
                            const idxB = order.findIndex(o => b.toLowerCase().includes(o));
                            if (idxA === -1 && idxB === -1) return a.localeCompare(b);
                            if (idxA === -1) return 1;
                            if (idxB === -1) return -1;
                            return idxA - idxB;
                        });
                        this.detectedModels = available;
                    }
                }
            } catch (e) {
                console.error("Nepavyko gauti modelių sąrašo:", e);
            }
        }

        const models = (this.detectedModels && this.detectedModels.length > 0)
            ? this.detectedModels
            : ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];

        let lastError = null;

        for (const modelName of models) {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
            let attempts = 3;
            let delayMs = 1000;

            for (let i = 0; i < attempts; i++) {
                try {
                    const parts = [{ text: promptText }];
                    if (inlineData) parts.push({ inlineData });

                    const generationConfig = expectJson
                        ? { responseMimeType: "application/json", temperature: 0.2 }
                        : { temperature: 0.4 };

                    const response = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            contents: [{ parts }],
                            generationConfig
                        })
                    });

                    if (response.status === 503 || response.status === 429) {
                        if (i < attempts - 1) {
                            const statusMsg = `Modelis ${modelName} užimtas (${response.status}).<br>Bandoma vėl po ${Math.round(delayMs / 1000)}s...`;
                            if (onStatusUpdate) onStatusUpdate(statusMsg);
                            await new Promise(resolve => setTimeout(resolve, delayMs));
                            delayMs *= 2;
                            continue;
                        }
                    }

                    if (!response.ok) {
                        let errorMsg = `API status ${response.status}`;
                        try {
                            const errData = await response.json();
                            if (errData?.error?.message) errorMsg += `: ${errData.error.message}`;
                        } catch (_) {}
                        throw new Error(errorMsg);
                    }

                    const data = await response.json();
                    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
                    if (!text) throw new Error("API atsakyme nerasta turinio.");

                    if (this.data.profile.selectedAiModel !== modelName) {
                        this.data.profile.selectedAiModel = modelName;
                        this.saveData();
                    }

                    return text;
                } catch (err) {
                    lastError = err;
                    if (onStatusUpdate) onStatusUpdate(`Modelis ${modelName} nepasiekiamas.<br>Bandomas kitas modelis...`);
                    break;
                }
            }
        }

        throw lastError || new Error("Nepavyko susisiekti su jokiu Gemini modeliu.");
    },

    async generateMealSuggestionWithAI() {
        const p = this.data.profile;
        if (!p.geminiApiKey) return this.showToast("Nerastas API raktas!", 'error');

        const c = this.getActiveDayRecord(false) || { totalKcal: 0, totalProtein: 0, totalFat: 0, totalCarbs: 0, totalFiber: 0 };
        const remainingKcal = Math.max(0, (p.tdee || 0) - (c.totalKcal || 0));
        const remainingP = Math.max(0, (p.macros.protein || 0) - (c.totalProtein || 0));
        const remainingF = Math.max(0, (p.macros.fat || 0) - (c.totalFat || 0));
        const remainingC = Math.max(0, (p.macros.carbs || 0) - (c.totalCarbs || 0));
        const remainingFib = Math.max(0, (p.macros.fiber || 0) - (c.totalFiber || 0));

        const mealType = document.getElementById('aiMealType').value;
        const userPrompt = document.getElementById('aiUserPrompt').value.trim();

        const loader = document.getElementById('aiLoader');
        const resultCard = document.getElementById('aiResultCard');
        const generateBtn = document.getElementById('aiGenerateBtn');

        loader.classList.remove('hidden');
        const loaderTextSpan = loader.querySelector('span:last-of-type');
        if (loaderTextSpan) loaderTextSpan.innerHTML = "AI kuria receptą pagal jūsų kalorijas...";
        resultCard.classList.add('hidden');
        generateBtn.disabled = true;

        let mealTypeLt = "užkandį", targetShare = 0.15;
        if (mealType === 'breakfast') { mealTypeLt = "pusryčius"; targetShare = 0.30; }
        else if (mealType === 'lunch') { mealTypeLt = "pietus"; targetShare = 0.40; }
        else if (mealType === 'dinner') { mealTypeLt = "vakarienę"; targetShare = 0.25; }

        let targetVal = remainingKcal * targetShare;
        if (targetVal < 120) targetVal = Math.max(150, remainingKcal);
        if (targetVal > 600) targetVal = 450;

        let restrictionPrompt = "";
        if (mealType === 'dinner' && p.avoidDairyInEvening) {
            restrictionPrompt = "GRIEŽTAI NENAUDOK pieno produktų (varškės, jogurto, sūrio, kefyro, pieno ir pan.).";
        }

        const activeTags = Array.from(document.querySelectorAll('.ai-tag.active')).map(t => t.innerText);
        const tagsPrompt = activeTags.length > 0 ? `\n- Papildomi filtrai: ${activeTags.join(', ')}.` : '';
        const avoidedMealsPrompt = (this.data.recentAiSuggestions?.length > 0)
            ? `\nNENAUDOK šių neseniai siūlytų patiekalų: ${this.data.recentAiSuggestions.join(', ')}.`
            : '';

        const eatenTodaySummary = (c.items && c.items.length > 0)
            ? `\nKą vartotojas JAU suvalgė šią dieną (atsižvelk į tai, kad papildytum mitybą ir nekartotum to paties):\n${JSON.stringify(this.summarizeDayByMealSlots(c), null, 2)}`
            : '';

        const timingGuidance = mealType === 'dinner'
            ? '\n- Vakarienė turėtų būti lengviau virškinama, su pakankamai baltymų ir daržovių/skaidulų, be perteklinio cukraus ar sunkių riebalų.'
            : mealType === 'snack'
                ? '\n- Užkandis turėtų būti sotus ir maistingas (su baltymais arba skaidulomis), ne „tuščios“ kalorijos.'
                : mealType === 'breakfast'
                    ? '\n- Pusryčiai turėtų suteikti energijos ir sotumo (baltymai + skaidulos).'
                    : '\n- Pietūs turėtų būti subalansuotas pagrindinis dienos valgis.';

        const promptText = `Esate profesionalus mitybos asistentas. Sugeneruokite vieną skanų patiekalą (${mealTypeLt}).
Biudžetas:
- Šiam valgiui skirta ~${Math.round(targetVal)} kcal.
- Likusiai dienai liko: ${Math.round(remainingKcal)} kcal (B: ${Math.round(remainingP)}g, R: ${Math.round(remainingF)}g, A: ${Math.round(remainingC)}g, Skaidulos: ${Math.round(remainingFib)}g).
- Vartotojo pageidavimas / ingredientai: "${userPrompt || 'nėra'}".${tagsPrompt}${avoidedMealsPrompt}${timingGuidance}
${restrictionPrompt}${eatenTodaySummary}

Grąžinkite TIK JSON:
{
  "name": "Patiekalo pavadinimas",
  "ingredients": "Ingredientai su gramais ir trumpa eiga",
  "kcal": 350,
  "protein": 25,
  "fat": 10,
  "carbs": 40,
  "fiber": 6
}`;

        try {
            const responseText = await this.callGeminiAPI(promptText, null, (msg) => {
                if (loaderTextSpan) loaderTextSpan.innerHTML = msg;
            }, true);
            const parsed = JSON.parse(responseText);
            if (!parsed.name || parsed.kcal === undefined) throw new Error("JSON formatas neteisingas.");

            this.lastAiGeneratedMeal = { ...parsed, mealType };

            document.getElementById('aiGeneratedName').innerText = parsed.name;
            document.getElementById('aiKcalVal').innerText = Math.round(parsed.kcal);
            document.getElementById('aiProteinVal').innerText = `${Math.round(parsed.protein || 0)}g`;
            document.getElementById('aiFatVal').innerText = `${Math.round(parsed.fat || 0)}g`;
            document.getElementById('aiCarbsVal').innerText = `${Math.round(parsed.carbs || 0)}g`;
            document.getElementById('aiFiberVal').innerText = `${Math.round(parsed.fiber || 0)}g`;
            document.getElementById('aiGeneratedIngredients').innerText = parsed.ingredients;

            loader.classList.add('hidden');
            resultCard.classList.remove('hidden');
        } catch (err) {
            console.error(err);
            this.showToast(`AI klaida: ${err.message}`, 'error');
            loader.classList.add('hidden');
        } finally {
            generateBtn.disabled = false;
            if (loaderTextSpan) loaderTextSpan.innerHTML = "AI kuria receptą pagal jūsų kalorijas...";
        }
    },

    addAiGeneratedMealToLog() {
        const meal = this.lastAiGeneratedMeal;
        if (!meal) return;

        const dayRec = this.getActiveDayRecord(true);
        const consumed = {
            id: Date.now() + Math.floor(Math.random() * 100),
            timestamp: new Date().toLocaleTimeString('lt-LT', { hour: '2-digit', minute: '2-digit' }),
            mealType: meal.mealType || this.getDefaultMealSlot(),
            name: `AI: ${meal.name}`,
            weight: 300,
            displayAmount: '1 porcija',
            type: 'meal',
            kcal: meal.kcal || 0,
            protein: meal.protein || 0,
            fat: meal.fat || 0,
            carbs: meal.carbs || 0,
            fiber: meal.fiber || 0
        };

        if (!dayRec.items) dayRec.items = [];
        dayRec.items.push(consumed);
        this.recalculateDayTotals(dayRec);

        if (!this.data.recentAiSuggestions) this.data.recentAiSuggestions = [];
        if (!this.data.recentAiSuggestions.includes(meal.name)) {
            this.data.recentAiSuggestions.push(meal.name);
            if (this.data.recentAiSuggestions.length > 5) this.data.recentAiSuggestions.shift();
        }

        this.saveData();
        this.updateSummaryUI();
        this.renderTodayMeals();

        this.lastAiGeneratedMeal = null;
        this.closeModal('aiSuggestModal');
        this.showToast(`Pridėta: ${consumed.name} (+${Math.round(consumed.kcal)} kcal)`);
    },

    // --- AI MAISTO ATPAŽINIMAS IŠ NUOTRAUKOS ---
    openPhotoRecognitionModal() {
        const p = this.data.profile;
        const hasApiKey = p.geminiApiKey && p.geminiApiKey.trim().length > 5;

        document.getElementById('aiPhotoNoKeyWrapper').classList.toggle('hidden', hasApiKey);
        document.getElementById('aiPhotoActiveWrapper').classList.toggle('hidden', !hasApiKey);
        if (hasApiKey) {
            this.resetPhotoUpload(null);
            this.selectMealSlot('aiPhotoMealSlotPills', this.getDefaultMealSlot());
        }

        this.showModal('aiPhotoRecognitionModal');
    },

    handlePhotoUpload(event) {
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            document.getElementById('aiPhotoPreviewImg').src = e.target.result;
            document.getElementById('aiPhotoPreviewWrapper').classList.remove('hidden');
            document.getElementById('aiPhotoUploadArea').classList.add('hidden');
            document.getElementById('aiPhotoAnalyzeBtn').classList.remove('hidden');
            document.getElementById('aiPhotoHintArea')?.classList.remove('hidden');

            this.currentPhotoBase64 = e.target.result.split(',')[1];
            this.currentPhotoMimeType = file.type;
        };
        reader.readAsDataURL(file);
    },

    resetPhotoUpload(event) {
        if (event) {
            event.stopPropagation();
            event.preventDefault();
        }
        document.getElementById('aiPhotoPreviewWrapper').classList.add('hidden');
        document.getElementById('aiPhotoUploadArea').classList.remove('hidden');
        document.getElementById('aiPhotoAnalyzeBtn').classList.add('hidden');
        document.getElementById('aiPhotoResultCard').classList.add('hidden');
        document.getElementById('aiPhotoHintArea')?.classList.add('hidden');
        const hintInput = document.getElementById('aiPhotoHintInput');
        if (hintInput) hintInput.value = '';

        const inputCam = document.getElementById('aiPhotoFileInputCamera');
        const inputGal = document.getElementById('aiPhotoFileInputGallery');
        if (inputCam) inputCam.value = '';
        if (inputGal) inputGal.value = '';

        this.currentPhotoBase64 = null;
        this.currentPhotoMimeType = null;
    },

    async analyzeFoodPhoto() {
        if (!this.data.profile.geminiApiKey) return this.showToast("Nerastas API raktas!", 'error');
        if (!this.currentPhotoBase64) return this.showToast("Pirmiausia pasirinkite nuotrauką!", 'error');

        const loader = document.getElementById('aiPhotoLoader');
        const resultCard = document.getElementById('aiPhotoResultCard');
        const analyzeBtn = document.getElementById('aiPhotoAnalyzeBtn');
        const previewWrapper = document.getElementById('aiPhotoPreviewWrapper');

        loader.classList.remove('hidden');
        resultCard.classList.add('hidden');
        analyzeBtn.disabled = true;

        const hint = document.getElementById('aiPhotoHintInput')?.value.trim() || '';
        let promptText = `Esate profesionalus mitybos asistentas. Išanalizuokite šią maisto nuotrauką. Identifikuokite patiekalą, apytikslį svorį, sudedamąsias dalis ir maistinę vertę (kcal, baltymai, riebalai, angliavandeniai, skaidulos).`;
        if (hint) promptText += `\nVartotojo patikslinimai: "${hint}".`;
        promptText += `\nGrąžinkite TIK JSON:
{
  "name": "Patiekalo pavadinimas",
  "ingredients": "Apytiksliai ingredientai su gramais",
  "kcal": 450,
  "protein": 35,
  "fat": 15,
  "carbs": 40,
  "fiber": 4
}`;

        try {
            const loaderTextSpan = loader.querySelector('span:last-of-type');
            const inlineData = { mimeType: this.currentPhotoMimeType, data: this.currentPhotoBase64 };
            const responseText = await this.callGeminiAPI(promptText, inlineData, (msg) => {
                if (loaderTextSpan) loaderTextSpan.innerHTML = msg;
            }, true);
            const parsed = JSON.parse(responseText);
            if (!parsed.name || parsed.kcal === undefined) throw new Error("JSON formatas neteisingas.");

            document.getElementById('aiPhotoMealName').value = parsed.name;
            document.getElementById('aiPhotoKcalVal').value = Math.round(parsed.kcal);
            document.getElementById('aiPhotoProteinVal').value = Math.round(parsed.protein || 0);
            document.getElementById('aiPhotoFatVal').value = Math.round(parsed.fat || 0);
            document.getElementById('aiPhotoCarbsVal').value = Math.round(parsed.carbs || 0);
            document.getElementById('aiPhotoFiberVal').value = Math.round(parsed.fiber || 0);
            document.getElementById('aiPhotoIngredients').value = parsed.ingredients || '';

            loader.classList.add('hidden');
            resultCard.classList.remove('hidden');
            analyzeBtn.classList.add('hidden');
            previewWrapper.classList.add('hidden');
        } catch (err) {
            console.error(err);
            this.showToast(`Nuotraukos analizės klaida: ${err.message}`, 'error');
            loader.classList.add('hidden');
        } finally {
            analyzeBtn.disabled = false;
            const loaderTextSpan = loader.querySelector('span:last-of-type');
            if (loaderTextSpan) loaderTextSpan.innerHTML = "AI analizuoja nuotraukoje esantį maistą...";
        }
    },

    addPhotoMealToLog() {
        const name = document.getElementById('aiPhotoMealName').value.trim() || "Patiekalas iš nuotraukos";
        const kcal = parseFloat(document.getElementById('aiPhotoKcalVal').value) || 0;
        const protein = parseFloat(document.getElementById('aiPhotoProteinVal').value) || 0;
        const fat = parseFloat(document.getElementById('aiPhotoFatVal').value) || 0;
        const carbs = parseFloat(document.getElementById('aiPhotoCarbsVal').value) || 0;
        const fiber = parseFloat(document.getElementById('aiPhotoFiberVal').value) || 0;
        const ingredients = document.getElementById('aiPhotoIngredients').value.trim() || "";

        const dayRec = this.getActiveDayRecord(true);
        const consumed = {
            id: Date.now() + Math.floor(Math.random() * 100),
            timestamp: new Date().toLocaleTimeString('lt-LT', { hour: '2-digit', minute: '2-digit' }),
            mealType: this.getSelectedMealSlot('aiPhotoMealSlotPills'),
            name: `Foto: ${name}`,
            weight: 1,
            displayAmount: '1 porcija',
            type: 'meal',
            kcal, protein, fat, carbs, fiber,
            notes: ingredients
        };

        if (!dayRec.items) dayRec.items = [];
        dayRec.items.push(consumed);
        this.recalculateDayTotals(dayRec);

        this.saveData();
        this.updateSummaryUI();
        this.renderTodayMeals();
        this.closeModal('aiPhotoRecognitionModal');
        this.showToast(`Pridėta: ${consumed.name} (+${Math.round(kcal)} kcal)`);
    },

    async recalculatePhotoMacros() {
        if (!this.data.profile.geminiApiKey) return this.showToast("Nerastas API raktas!", 'error');
        const ingredientsText = document.getElementById('aiPhotoIngredients').value.trim();
        if (!ingredientsText) return this.showToast("Ingredientų sąrašas tuščias!", 'error');

        const btn = document.getElementById('aiPhotoRecalculateBtn');
        const originalText = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<span class="material-icons-round" style="animation: spin 2s linear infinite; font-size: 16px;">sync</span> Perskaičiuojama...`;

        const promptText = `Apskaičiuokite maistinę vertę (1 porcijai) pagal ingredientus: "${ingredientsText}". Grąžinkite TIK JSON:
{ "kcal": 350, "protein": 25, "fat": 10, "carbs": 40, "fiber": 5 }`;

        try {
            const responseText = await this.callGeminiAPI(promptText, null, null, true);
            const parsed = JSON.parse(responseText);
            if (parsed.kcal === undefined) throw new Error("JSON formatas neteisingas.");

            document.getElementById('aiPhotoKcalVal').value = Math.round(parsed.kcal);
            document.getElementById('aiPhotoProteinVal').value = Math.round(parsed.protein || 0);
            document.getElementById('aiPhotoFatVal').value = Math.round(parsed.fat || 0);
            document.getElementById('aiPhotoCarbsVal').value = Math.round(parsed.carbs || 0);
            document.getElementById('aiPhotoFiberVal').value = Math.round(parsed.fiber || 0);
            this.showToast('Maistinė vertė perskaičiuota!');
        } catch (err) {
            this.showToast(`Klaida: ${err.message}`, 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    },

    // --- INTERNETINĖ IR VIETINĖ PAIEŠKA + BARKODAI ---
    setupOnlineSearch() {
        const btn = document.getElementById('onlineSearchBtn');
        const input = document.getElementById('onlineSearchInput');
        if (!btn || !input) return;

        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.searchOpenFoodFacts(input.value);
        });
        btn.addEventListener('click', () => {
            this.searchOpenFoodFacts(input.value);
        });
    },

    basicFoodsDatabase: [
        { product_name: "Obuolys", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 52, proteins_100g: 0.3, fat_100g: 0.2, carbohydrates_100g: 14, fiber_100g: 2.4 } },
        { product_name: "Bananas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 89, proteins_100g: 1.1, fat_100g: 0.3, carbohydrates_100g: 23, fiber_100g: 2.6 } },
        { product_name: "Kriaušė", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 57, proteins_100g: 0.4, fat_100g: 0.1, carbohydrates_100g: 15, fiber_100g: 3.1 } },
        { product_name: "Apelsinas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 47, proteins_100g: 0.9, fat_100g: 0.1, carbohydrates_100g: 12, fiber_100g: 2.4 } },
        { product_name: "Mandarinai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 53, proteins_100g: 0.8, fat_100g: 0.3, carbohydrates_100g: 13, fiber_100g: 1.8 } },
        { product_name: "Kiviai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 61, proteins_100g: 1.1, fat_100g: 0.5, carbohydrates_100g: 15, fiber_100g: 3 } },
        { product_name: "Braškės", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 32, proteins_100g: 0.7, fat_100g: 0.3, carbohydrates_100g: 7.7, fiber_100g: 2 } },
        { product_name: "Šilauogės (Mėlynės)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 57, proteins_100g: 0.7, fat_100g: 0.3, carbohydrates_100g: 14, fiber_100g: 2.4 } },
        { product_name: "Vyšnios", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 50, proteins_100g: 1, fat_100g: 0.3, carbohydrates_100g: 12, fiber_100g: 1.6 } },
        { product_name: "Slyva", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 46, proteins_100g: 0.7, fat_100g: 0.3, carbohydrates_100g: 11, fiber_100g: 1.4 } },
        { product_name: "Vynuogės", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 69, proteins_100g: 0.7, fat_100g: 0.2, carbohydrates_100g: 18, fiber_100g: 0.9 } },
        { product_name: "Ananasas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 50, proteins_100g: 0.5, fat_100g: 0.1, carbohydrates_100g: 13, fiber_100g: 1.4 } },
        { product_name: "Melionas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 34, proteins_100g: 0.8, fat_100g: 0.2, carbohydrates_100g: 8, fiber_100g: 0.9 } },
        { product_name: "Arbūzas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 30, proteins_100g: 0.6, fat_100g: 0.2, carbohydrates_100g: 8, fiber_100g: 0.4 } },
        { product_name: "Avietės", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 52, proteins_100g: 1.2, fat_100g: 0.7, carbohydrates_100g: 12, fiber_100g: 6.5 } },
        { product_name: "Gervuogės", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 43, proteins_100g: 1.4, fat_100g: 0.5, carbohydrates_100g: 10, fiber_100g: 5 } },
        { product_name: "Persikas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 39, proteins_100g: 0.9, fat_100g: 0.2, carbohydrates_100g: 10, fiber_100g: 1.5 } },
        { product_name: "Nektarinas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 44, proteins_100g: 1, fat_100g: 0.3, carbohydrates_100g: 11, fiber_100g: 1.7 } },
        { product_name: "Abrikosas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 48, proteins_100g: 1.4, fat_100g: 0.4, carbohydrates_100g: 11, fiber_100g: 2 } },
        { product_name: "Greipfrutas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 42, proteins_100g: 0.8, fat_100g: 0.1, carbohydrates_100g: 11, fiber_100g: 1.6 } },
        { product_name: "Mango (Mangas)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 60, proteins_100g: 0.8, fat_100g: 0.4, carbohydrates_100g: 15, fiber_100g: 1.6 } },
        { product_name: "Granatas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 83, proteins_100g: 1.7, fat_100g: 1.2, carbohydrates_100g: 19, fiber_100g: 4 } },
        { product_name: "Pomidoras", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 18, proteins_100g: 0.9, fat_100g: 0.2, carbohydrates_100g: 3.9, fiber_100g: 1.2 } },
        { product_name: "Agurkas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 15, proteins_100g: 0.6, fat_100g: 0.1, carbohydrates_100g: 3.6, fiber_100g: 0.5 } },
        { product_name: "Paprika", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 31, proteins_100g: 1, fat_100g: 0.3, carbohydrates_100g: 6, fiber_100g: 2 } },
        { product_name: "Svogūnas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 40, proteins_100g: 1.1, fat_100g: 0.1, carbohydrates_100g: 9.3, fiber_100g: 1.7 } },
        { product_name: "Česnakas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 149, proteins_100g: 6.4, fat_100g: 0.5, carbohydrates_100g: 33, fiber_100g: 2.1 } },
        { product_name: "Morka", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 41, proteins_100g: 0.9, fat_100g: 0.2, carbohydrates_100g: 9.6, fiber_100g: 2.8 } },
        { product_name: "Avokadas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 160, proteins_100g: 2, fat_100g: 15, carbohydrates_100g: 9, fiber_100g: 7 } },
        { product_name: "Cukinija", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 17, proteins_100g: 1.2, fat_100g: 0.3, carbohydrates_100g: 3, fiber_100g: 1 } },
        { product_name: "Baklažanas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 25, proteins_100g: 1, fat_100g: 0.2, carbohydrates_100g: 6, fiber_100g: 3 } },
        { product_name: "Brokoliai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 34, proteins_100g: 2.8, fat_100g: 0.4, carbohydrates_100g: 7, fiber_100g: 2.6 } },
        { product_name: "Žiedinis kopūstas (Kalafioras)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 25, proteins_100g: 2, fat_100g: 0.3, carbohydrates_100g: 5, fiber_100g: 2 } },
        { product_name: "Baltagūžis kopūstas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 25, proteins_100g: 1.3, fat_100g: 0.1, carbohydrates_100g: 6, fiber_100g: 2.5 } },
        { product_name: "Raudonasis kopūstas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 31, proteins_100g: 1.4, fat_100g: 0.2, carbohydrates_100g: 7, fiber_100g: 2.1 } },
        { product_name: "Pekino kopūstas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 16, proteins_100g: 1.2, fat_100g: 0.2, carbohydrates_100g: 3, fiber_100g: 1.2 } },
        { product_name: "Briuselio kopūstai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 43, proteins_100g: 3.4, fat_100g: 0.3, carbohydrates_100g: 9, fiber_100g: 3.8 } },
        { product_name: "Ridikėliai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 16, proteins_100g: 0.7, fat_100g: 0.1, carbohydrates_100g: 3.4, fiber_100g: 1.6 } },
        { product_name: "Salierai (lapkočiai)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 16, proteins_100g: 0.7, fat_100g: 0.2, carbohydrates_100g: 3, fiber_100g: 1.6 } },
        { product_name: "Burokėliai (žali)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 43, proteins_100g: 1.6, fat_100g: 0.2, carbohydrates_100g: 10, fiber_100g: 2.8 } },
        { product_name: "Špinatai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 23, proteins_100g: 2.9, fat_100g: 0.4, carbohydrates_100g: 4, fiber_100g: 2.2 } },
        { product_name: "Poras", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 61, proteins_100g: 1.5, fat_100g: 0.3, carbohydrates_100g: 14, fiber_100g: 1.8 } },
        { product_name: "Kukurūzai (saldieji)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 86, proteins_100g: 3.3, fat_100g: 1.4, carbohydrates_100g: 19, fiber_100g: 2 } },
        { product_name: "Žirneliai (žalieji)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 81, proteins_100g: 5.4, fat_100g: 0.4, carbohydrates_100g: 14, fiber_100g: 5 } },
        { product_name: "Šparaginės pupelės", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 31, proteins_100g: 1.8, fat_100g: 0.2, carbohydrates_100g: 7, fiber_100g: 2.7 } },
        { product_name: "Moliūgas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 26, proteins_100g: 1, fat_100g: 0.1, carbohydrates_100g: 6, fiber_100g: 0.5 } },
        { product_name: "Smydrai (Šparagai)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 20, proteins_100g: 2.2, fat_100g: 0.1, carbohydrates_100g: 4, fiber_100g: 2.1 } },
        { product_name: "Saldžioji bulvė (Batatas)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 86, proteins_100g: 1.6, fat_100g: 0.1, carbohydrates_100g: 20, fiber_100g: 3 } },
        { product_name: "Bulvės (žalios)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 77, proteins_100g: 2, fat_100g: 0.1, carbohydrates_100g: 17, fiber_100g: 2.2 } },
        { product_name: "Salotų lapai (Iceberg kt.)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 14, proteins_100g: 0.9, fat_100g: 0.1, carbohydrates_100g: 2.9, fiber_100g: 1.2 } },
        { product_name: "Kiaušinis", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 143, proteins_100g: 13, fat_100g: 10, carbohydrates_100g: 0.7, fiber_100g: 0 } },
        { product_name: "Vištienos krūtinėlė (žalia)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 110, proteins_100g: 23, fat_100g: 1.2, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Vištienos krūtinėlė (kepta/virta)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 165, proteins_100g: 31, fat_100g: 3.6, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Kiauliena (liesa)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 143, proteins_100g: 21, fat_100g: 6, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Jautiena (liesa)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 250, proteins_100g: 26, fat_100g: 15, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Lašiša (žalia)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 208, proteins_100g: 20, fat_100g: 13, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Pienas 2.5%", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 54, proteins_100g: 3.2, fat_100g: 2.5, carbohydrates_100g: 4.7, fiber_100g: 0 } },
        { product_name: "Kefyras 2.5%", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 50, proteins_100g: 2.8, fat_100g: 2.5, carbohydrates_100g: 4, fiber_100g: 0 } },
        { product_name: "Varškė 9%", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 159, proteins_100g: 16, fat_100g: 9, carbohydrates_100g: 2, fiber_100g: 0 } },
        { product_name: "Varškė liesa (0.5%)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 85, proteins_100g: 18, fat_100g: 0.5, carbohydrates_100g: 1.8, fiber_100g: 0 } },
        { product_name: "Graikiškas jogurtas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 97, proteins_100g: 9, fat_100g: 5, carbohydrates_100g: 4, fiber_100g: 0 } },
        { product_name: "Sūris Fermentinis (~45%)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 345, proteins_100g: 25, fat_100g: 27, carbohydrates_100g: 1, fiber_100g: 0 } },
        { product_name: "Ryžiai (nevirti)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 360, proteins_100g: 7, fat_100g: 1, carbohydrates_100g: 80, fiber_100g: 1 } },
        { product_name: "Grikių kruopos (nevirtos)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 343, proteins_100g: 13, fat_100g: 3.4, carbohydrates_100g: 71, fiber_100g: 10 } },
        { product_name: "Avižiniai dribsniai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 389, proteins_100g: 17, fat_100g: 7, carbohydrates_100g: 66, fiber_100g: 10 } },
        { product_name: "Makaronai (nevirti)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 371, proteins_100g: 13, fat_100g: 1.5, carbohydrates_100g: 74, fiber_100g: 3 } },
        { product_name: "Kvietiniai miltai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 364, proteins_100g: 10, fat_100g: 1, carbohydrates_100g: 76, fiber_100g: 3 } },
        { product_name: "Ruginė juoda duona", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 259, proteins_100g: 6, fat_100g: 1, carbohydrates_100g: 56, fiber_100g: 6 } },
        { product_name: "Batono riekė", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 265, proteins_100g: 9, fat_100g: 3.2, carbohydrates_100g: 49, fiber_100g: 2.7 } },
        { product_name: "Sviestas 82%", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 717, proteins_100g: 0.8, fat_100g: 82, carbohydrates_100g: 0.8, fiber_100g: 0 } },
        { product_name: "Alyvuogių aliejus", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 884, proteins_100g: 0, fat_100g: 100, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Saulėgrąžų aliejus", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 884, proteins_100g: 0, fat_100g: 100, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Graikiniai riešutai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 654, proteins_100g: 15, fat_100g: 65, carbohydrates_100g: 14, fiber_100g: 7 } },
        { product_name: "Migdolai", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 579, proteins_100g: 21, fat_100g: 50, carbohydrates_100g: 22, fiber_100g: 13 } },
        { product_name: "Žemės riešutų sviestas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 588, proteins_100g: 25, fat_100g: 50, carbohydrates_100g: 20, fiber_100g: 6 } },
        { product_name: "Tunas (savo sultyse)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 116, proteins_100g: 26, fat_100g: 1, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Tunas (aliejuje)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 198, proteins_100g: 29, fat_100g: 8, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Silkių filė (aliejuje)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 250, proteins_100g: 18, fat_100g: 20, carbohydrates_100g: 0, fiber_100g: 0 } },
        { product_name: "Medus", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 304, proteins_100g: 0.3, fat_100g: 0, carbohydrates_100g: 82, fiber_100g: 0.2 } },
        { product_name: "Cukrus", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 387, proteins_100g: 0, fat_100g: 0, carbohydrates_100g: 100, fiber_100g: 0 } },
        { product_name: "Juodas šokoladas (70%)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 598, proteins_100g: 7.8, fat_100g: 42, carbohydrates_100g: 36, fiber_100g: 10 } },
        { product_name: "Pieninis šokoladas", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 535, proteins_100g: 7.6, fat_100g: 29, carbohydrates_100g: 59, fiber_100g: 3.4 } },
        { product_name: "Grikiai (virti)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 92, proteins_100g: 3.4, fat_100g: 0.6, carbohydrates_100g: 20, fiber_100g: 2.7 } },
        { product_name: "Ryžiai (virti)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 130, proteins_100g: 2.7, fat_100g: 0.3, carbohydrates_100g: 28, fiber_100g: 0.4 } },
        { product_name: "Makaronai (virti)", brands: "Baziniai", nutriments: { 'energy-kcal_100g': 158, proteins_100g: 5.8, fat_100g: 0.9, carbohydrates_100g: 31, fiber_100g: 1.8 } }
    ],

    searchOpenFoodFacts(query, customUrl = null) {
        if (!query || query.trim().length === 0) return;

        const loader = document.getElementById('onlineLoader');
        const list = document.getElementById('onlineSearchResults');
        if (!loader || !list) return;

        loader.classList.remove('hidden');
        if (!customUrl) list.innerHTML = '';

        const queryLower = query.toLowerCase().trim();
        const localMatches = this.basicFoodsDatabase.filter(food =>
            food.product_name.toLowerCase().includes(queryLower)
        );

        const url = customUrl || `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=15`;

        fetch(url)
            .then(res => {
                if (!res.ok) throw new Error(`Serverio klaida: ${res.status}`);
                return res.json();
            })
            .then(data => {
                loader.classList.add('hidden');
                const productsToRender = [...localMatches, ...(data.products || [])];
                if (productsToRender.length === 0) {
                    list.innerHTML = '<li class="empty-state">Rezultatų nerasta. Bandykite anglišką žodį arba barkodų skenerį.</li>';
                    return;
                }
                this.renderOnlineSearchResults(productsToRender);
            })
            .catch(err => {
                if (url.includes('.org')) {
                    this.searchOpenFoodFacts(query, url.replace('.org', '.net'));
                    return;
                }
                loader.classList.add('hidden');
                if (localMatches.length > 0) {
                    this.renderOnlineSearchResults(localMatches);
                    list.innerHTML += `<li class="empty-state" style="font-size:12px;">Išorinis serveris nepasiekiamas – rodomi vietiniai baziniai produktai.</li>`;
                } else {
                    list.innerHTML = `<li class="empty-state" style="color:var(--danger)">Nepavyko susisiekti su baze.<br><small>${this.escapeHtml(err.message)}</small></li>`;
                }
            });
    },

    renderOnlineSearchResults(products) {
        const list = document.getElementById('onlineSearchResults');
        if (!list) return;
        list.innerHTML = '';

        const validProducts = [];
        products.forEach(p => {
            const nutriments = p.nutriments || {};
            let kcal = nutriments['energy-kcal_100g'] ?? (nutriments['energy_100g'] !== undefined ? nutriments['energy_100g'] / 4.184 : undefined);
            if (kcal !== undefined && !isNaN(kcal) && kcal >= 0) {
                validProducts.push({ p, kcal });
            }
        });

        if (validProducts.length === 0) {
            list.innerHTML = '<li class="empty-state">Trūksta maistinės vertės duomenų.</li>';
            return;
        }

        validProducts.forEach(item => {
            const p = item.p;
            const kcal = Math.round(item.kcal);
            const name = p.product_name || p.generic_name || 'Produktas';
            const brand = p.brands ? `(${p.brands.split(',')[0]})` : '';
            const n = p.nutriments || {};
            const protein = Math.round((n.proteins_100g || 0) * 10) / 10;
            const fat = Math.round((n.fat_100g || 0) * 10) / 10;
            const carbs = Math.round((n.carbohydrates_100g || 0) * 10) / 10;
            const fiber = Math.round((n.fiber_100g || 0) * 10) / 10;

            const safeNameStr = encodeURIComponent(`${name} ${brand}`.trim());
            const li = document.createElement('li');
            li.className = 'glass-card mt-10';
            li.style.padding = '12px';

            li.innerHTML = `
                <div style="margin-bottom: 10px;">
                    <strong style="font-size: 14px;">${this.escapeHtml(name)} <span style="color:var(--text-muted); font-weight:400;">${this.escapeHtml(brand)}</span></strong>
                    <div style="font-size: 12px; color: var(--text-muted); margin-top: 3px;">
                        100g: <strong style="color:var(--text-main);">${kcal} kcal</strong> · B:${protein} R:${fat} A:${carbs} S:${fiber}
                    </div>
                </div>
                <div class="row" style="gap: 8px;">
                    <button class="btn btn-primary btn-compact col" style="background: rgba(255,255,255,0.1);" onclick="app.importOnlineFood('${safeNameStr}', ${kcal}, ${protein}, ${fat}, ${carbs}, ${fiber}, false)">
                        <span class="material-icons-round">download</span> Išsaugoti
                    </button>
                    <button class="btn btn-primary btn-compact col" style="background: var(--success);" onclick="app.importOnlineFood('${safeNameStr}', ${kcal}, ${protein}, ${fat}, ${carbs}, ${fiber}, true)">
                        <span class="material-icons-round">add_circle</span> Ir valgyti
                    </button>
                </div>
            `;
            list.appendChild(li);
        });
    },

    importOnlineFood(encodedName, kcal, protein, fat, carbs, fiber = 0, openConsume = false) {
        const name = decodeURIComponent(encodedName);
        const existing = this.data.foods.find(f => f.name.toLowerCase() === name.toLowerCase());
        let foodObj = existing;

        if (!foodObj) {
            foodObj = {
                id: Date.now() + Math.floor(Math.random() * 10000),
                name, unit: 'g', weightPerUnit: 0,
                kcal, protein, fat, carbs, fiber,
                isFavorite: false, useCount: 0, lastUsed: 0, lastAmount: null, lastUnit: null
            };
            this.data.foods.push(foodObj);
            this.saveData();
            this.renderFoodsList(document.getElementById('foodSearch')?.value || '');
            this.showToast(`Išsaugota: ${name}`);
        } else {
            this.showToast(`Produktas jau yra sąraše: ${name}`, 'info');
        }

        this.closeModal('searchOnlineModal');
        this.closeModal('barcodeScannerModal');

        if (openConsume) {
            this.openConsumeModal(foodObj.id, 'food');
        }
    },

    startBarcodeScanner() {
        this.showModal('barcodeScannerModal');
        if (!this.barcodeScanner) {
            this.barcodeScanner = new Html5Qrcode("barcodeReader");
        }
        const config = { fps: 10, qrbox: { width: 250, height: 150 } };
        this.barcodeScanner.start(
            { facingMode: "environment" },
            config,
            (decodedText) => {
                this.stopBarcodeScanner();
                this.searchByBarcode(decodedText);
            },
            () => {}
        ).catch(err => {
            console.error(err);
            document.getElementById('barcodeStatus').innerText = "Kameros klaida arba nesuteiktas leidimas.";
        });
    },

    stopBarcodeScanner() {
        if (this.barcodeScanner) {
            this.barcodeScanner.stop().then(() => {
                this.closeModal('barcodeScannerModal');
            }).catch(() => this.closeModal('barcodeScannerModal'));
        } else {
            this.closeModal('barcodeScannerModal');
        }
    },

    searchByBarcode(barcode, customUrl = null) {
        const status = document.getElementById('barcodeStatus');
        if (status) status.innerText = `Ieškoma: ${barcode}...`;

        const url = customUrl || `https://world.openfoodfacts.org/api/v2/product/${barcode}`;
        fetch(url, { headers: { 'User-Agent': 'FoodTrackerApp - v3.0' } })
            .then(res => res.json())
            .then(data => {
                if (data.status === 1) {
                    const p = data.product;
                    const n = p.nutriments || {};
                    let kcal = n['energy-kcal_100g'] ?? (n['energy_100g'] !== undefined ? n['energy_100g'] / 4.184 : undefined);
                    if (kcal === undefined || isNaN(kcal)) return this.showToast("Nerasta kalorijų duomenų.", 'error');

                    const fullName = `${p.product_name || 'Produktas'} ${p.brands ? '(' + p.brands.split(',')[0] + ')' : ''}`.trim();
                    this.importOnlineFood(
                        encodeURIComponent(fullName),
                        Math.round(kcal),
                        Math.round((n.proteins_100g || 0) * 10) / 10,
                        Math.round((n.fat_100g || 0) * 10) / 10,
                        Math.round((n.carbohydrates_100g || 0) * 10) / 10,
                        Math.round((n.fiber_100g || 0) * 10) / 10,
                        true
                    );
                } else if (url.includes('.org')) {
                    this.searchByBarcode(barcode, url.replace('.org', '.net'));
                } else {
                    this.showToast("Produktas pagal barkodą nerastas.", 'error');
                }
            })
            .catch(() => {
                if (url.includes('.org')) {
                    this.searchByBarcode(barcode, url.replace('.org', '.net'));
                } else {
                    this.showToast("Ryšio klaida skenuojant barkodą.", 'error');
                }
            });
    },

    // --- GREITAS PRIDĖJIMAS (DAŽNIAUSI / MĖGSTAMI / VAKAR / CUSTOM) ---
    openAiHubModal() {
        this.showModal('aiHubModal');
    },

    toggleAiTag(el) {
        el.classList.toggle('active');
    },

    openQuickAddModal(mealSlot = null) {
        const slot = mealSlot || this.getDefaultMealSlot();
        this.selectMealSlot('quickAddMealSlotPills', slot);

        const searchInput = document.getElementById('quickSearchInput');
        if (searchInput) searchInput.value = '';
        document.getElementById('clearQuickSearchBtn')?.classList.add('hidden');

        document.getElementById('quickCustomName').value = '';
        document.getElementById('quickCustomKcal').value = '';
        document.getElementById('quickCustomProtein').value = '';
        document.getElementById('quickCustomFat').value = '';
        document.getElementById('quickCustomCarbs').value = '';
        document.getElementById('quickCustomFiber').value = '0';

        this.setQuickAddTab('frequent');
        this.showModal('quickAddModal');
    },

    setQuickAddTab(tab) {
        this.quickAddTab = tab;
        document.querySelectorAll('#quickAddTabs .filter-chip').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.qtab === tab);
        });

        const resultsList = document.getElementById('quickSearchResults');
        const customForm = document.getElementById('quickCustomLogForm');

        if (tab === 'custom') {
            resultsList.classList.add('hidden');
            customForm.classList.remove('hidden');
            setTimeout(() => document.getElementById('quickCustomName')?.focus(), 80);
        } else {
            resultsList.classList.remove('hidden');
            customForm.classList.add('hidden');
            this.searchQuickAdd(document.getElementById('quickSearchInput')?.value || '');
        }
    },

    searchQuickAdd(query) {
        const list = document.getElementById('quickSearchResults');
        const clearBtn = document.getElementById('clearQuickSearchBtn');
        if (!list) return;

        const q = (query || '').toLowerCase().trim();
        if (clearBtn) clearBtn.classList.toggle('hidden', !q);

        // Jei vartotojas pradėjo rašyti paiešką būdamas "custom" tabe – perjungti į paieškos rezultatus
        if (q && this.quickAddTab === 'custom') {
            this.quickAddTab = 'frequent';
            document.querySelectorAll('#quickAddTabs .filter-chip').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.qtab === 'frequent');
            });
            document.getElementById('quickSearchResults').classList.remove('hidden');
            document.getElementById('quickCustomLogForm').classList.add('hidden');
        }

        list.innerHTML = '';

        // Vakar tabas (kai paieška tuščia)
        if (!q && this.quickAddTab === 'yesterday') {
            const selDate = this.selectedDate || this.data.consumedToday.date;
            const prevDay = this.findPreviousDayWithItems(selDate);
            if (!prevDay || !prevDay.items || prevDay.items.length === 0) {
                list.innerHTML = '<li class="empty-state">Ankstesnių dienų valgių nerasta.</li>';
                return;
            }
            prevDay.items.forEach((it, idx) => {
                const li = document.createElement('li');
                li.className = 'quick-add-row';
                li.innerHTML = `
                    <div class="quick-add-info">
                        <span class="material-icons-round" style="color: var(--primary); font-size: 20px;">history</span>
                        <div style="min-width:0;">
                            <div style="font-weight:600; font-size:13.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${this.escapeHtml(it.name)}</div>
                            <div style="font-size:11px; color:var(--text-muted);">${this.escapeHtml(it.displayAmount || '')} · ${Math.round(it.kcal || 0)} kcal</div>
                        </div>
                    </div>
                    <button type="button" class="instant-add-btn" onclick="app.repeatSingleHistoryItem('${prevDay.date}', ${idx})">
                        + Pridėti
                    </button>
                `;
                list.appendChild(li);
            });
            return;
        }

        const foodsCandidates = this.data.foods.map(f => ({ ...f, itemType: 'food' }));
        const mealsCandidates = this.data.meals.map(m => ({ ...m, itemType: 'meal' }));
        let candidates = [...foodsCandidates, ...mealsCandidates];

        if (q) {
            candidates = candidates.filter(c => c.name.toLowerCase().includes(q));
            candidates = this.sortKitchenItems(candidates, 'usage').slice(0, 20);
        } else if (this.quickAddTab === 'favorites') {
            candidates = candidates.filter(c => c.isFavorite);
            candidates = this.sortKitchenItems(candidates, 'usage');
        } else {
            // frequent (top 15 pagal naudojimą ir naujumą)
            candidates = this.sortKitchenItems(candidates, 'usage').slice(0, 15);
        }

        if (candidates.length === 0) {
            let emptyText = q ? 'Nerasta produktų ar receptų.' : 'Kol kas nėra mėgstamų produktų ar receptų.';
            if (!q && this.quickAddTab === 'frequent') emptyText = 'Pridėkite produktų skiltyje „Virtuvė“ arba naudokite „+ Greitos kcal“.';
            list.innerHTML = `<li class="empty-state">${emptyText}</li>`;
            return;
        }

        candidates.forEach(item => {
            const li = document.createElement('li');
            li.className = 'quick-add-row';

            const icon = item.itemType === 'food' ? 'kitchen' : 'restaurant_menu';
            const iconColor = item.itemType === 'food' ? 'var(--primary)' : 'var(--success)';

            let details = '';
            if (item.itemType === 'food') {
                details = `${item.unit === 'vnt' ? '1 vnt' : `100${item.unit || 'g'}`}: ${Math.round(item.kcal)} kcal`;
            } else {
                const servings = item.servings && item.servings > 0 ? item.servings : 1;
                details = `1 porc.: ${Math.round(item.kcal / servings)} kcal`;
            }

            // Greito 1-paspaudimo mygtuko etiketė (jei žinomas paskutinis kiekis arba receptas)
            let instantBtnHtml = '';
            if (item.lastAmount || item.itemType === 'meal') {
                const amt = item.lastAmount || 1;
                const unit = item.lastUnit || (item.itemType === 'meal' ? 'portion' : (item.unit === 'vnt' ? 'vnt' : '1'));
                const shortUnit = unit === 'portion' ? 'porc.' : unit === 'vnt' ? 'vnt' : unit === '1_ml' ? 'ml' : unit === '1' ? 'g' : '';
                instantBtnHtml = `
                    <button type="button" class="instant-add-btn" onclick="app.instantConsume(${item.id}, '${item.itemType}')" title="Pridėti iš karto">
                        +${amt}${shortUnit}
                    </button>
                `;
            }

            li.innerHTML = `
                <div class="quick-add-info" onclick="app.openConsumeFromQuickAdd(${item.id}, '${item.itemType}')">
                    <span class="material-icons-round" style="color: ${iconColor}; font-size: 20px;">${icon}</span>
                    <div style="min-width: 0;">
                        <div style="font-weight: 600; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                            ${item.isFavorite ? '<span style="color:var(--star);">★</span> ' : ''}${this.escapeHtml(item.name)}
                        </div>
                        <div style="font-size: 11px; color: var(--text-muted);">${details}</div>
                    </div>
                </div>
                <div class="quick-add-actions">
                    ${instantBtnHtml}
                    <button class="icon-btn" type="button" onclick="app.openConsumeFromQuickAdd(${item.id}, '${item.itemType}')" style="color: var(--primary); padding: 4px;" title="Pasirinkti kiekį">
                        <span class="material-icons-round" style="font-size: 22px;">tune</span>
                    </button>
                </div>
            `;
            list.appendChild(li);
        });
    },

    openConsumeFromQuickAdd(id, type) {
        const slot = this.getSelectedMealSlot('quickAddMealSlotPills');
        this.closeModal('quickAddModal');
        this.openConsumeModal(id, type, slot);
    },

    repeatSingleHistoryItem(dateStr, itemIndex) {
        const histDay = this.data.history.find(h => h.date === dateStr);
        if (!histDay || !histDay.items || !histDay.items[itemIndex]) return;

        const orig = histDay.items[itemIndex];
        const slot = this.getSelectedMealSlot('quickAddMealSlotPills');
        const targetDay = this.getActiveDayRecord(true);
        if (!targetDay.items) targetDay.items = [];

        const cloned = {
            ...orig,
            id: Date.now() + Math.floor(Math.random() * 1000),
            timestamp: new Date().toLocaleTimeString('lt-LT', { hour: '2-digit', minute: '2-digit' }),
            mealType: slot
        };
        targetDay.items.push(cloned);
        this.recalculateDayTotals(targetDay);
        this.saveData();
        this.updateSummaryUI();
        this.renderTodayMeals();
        this.showToast(`Pridėta: ${cloned.name} (+${Math.round(cloned.kcal || 0)} kcal)`);
    },

    setupQuickCustomLogForm() {
        const form = document.getElementById('quickCustomLogForm');
        if (!form) return;

        const newForm = form.cloneNode(true);
        form.parentNode.replaceChild(newForm, form);

        newForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const name = document.getElementById('quickCustomName').value.trim() || 'Greitas įrašas';
            const kcal = parseFloat((document.getElementById('quickCustomKcal').value || '0').replace(',', '.')) || 0;
            const protein = parseFloat((document.getElementById('quickCustomProtein').value || '0').replace(',', '.')) || 0;
            const fat = parseFloat((document.getElementById('quickCustomFat').value || '0').replace(',', '.')) || 0;
            const carbs = parseFloat((document.getElementById('quickCustomCarbs').value || '0').replace(',', '.')) || 0;
            const fiber = parseFloat((document.getElementById('quickCustomFiber').value || '0').replace(',', '.')) || 0;
            const slot = this.getSelectedMealSlot('quickAddMealSlotPills');

            const consumed = {
                id: Date.now() + Math.floor(Math.random() * 1000),
                timestamp: new Date().toLocaleTimeString('lt-LT', { hour: '2-digit', minute: '2-digit' }),
                mealType: slot,
                name,
                weight: 100,
                displayAmount: '1 porcija',
                type: 'food',
                kcal, protein, fat, carbs, fiber
            };

            const dayRec = this.getActiveDayRecord(true);
            if (!dayRec.items) dayRec.items = [];
            dayRec.items.push(consumed);
            this.recalculateDayTotals(dayRec);

            this.saveData();
            this.updateSummaryUI();
            this.renderTodayMeals();
            this.closeModal('quickAddModal');
            newForm.reset();
            this.showToast(`Pridėta: ${name} (+${Math.round(kcal)} kcal)`);
        });
    },

    setKitchenTab(tab) {
        const foodsTab = document.getElementById('kitchen-tab-foods');
        const mealsTab = document.getElementById('kitchen-tab-meals');
        const foodsPanel = document.getElementById('kitchen-foods-panel');
        const mealsPanel = document.getElementById('kitchen-meals-panel');

        const isFoods = tab === 'foods';
        if (foodsTab) foodsTab.classList.toggle('active', isFoods);
        if (mealsTab) mealsTab.classList.toggle('active', !isFoods);
        if (foodsPanel) foodsPanel.classList.toggle('hidden', !isFoods);
        if (mealsPanel) mealsPanel.classList.toggle('hidden', isFoods);
    }
};

// Paleisti programą užsikrovus
window.addEventListener('DOMContentLoaded', () => {
    app.init();
});
