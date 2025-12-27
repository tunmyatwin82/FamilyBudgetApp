import { MaterialCommunityIcons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { addMonths, endOfMonth, endOfWeek, format, isSameDay, isWithinInterval, startOfMonth, startOfWeek, subMonths } from 'date-fns';
import { addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, orderBy, query, setDoc, Timestamp, updateDoc } from "firebase/firestore";
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { BarChart, PieChart } from "react-native-chart-kit";
import { db } from '../firebaseConfig';

const screenWidth = Dimensions.get("window").width;
const FAMILY_MEMBERS = ['ဖေဖေ', 'မေမေ', 'သားကြီး', 'သမီး'];
const CATEGORIES: any = {
  'အစားအသောက်': { icon: 'food', color: '#FF6384' },
  'လမ်းစရိတ်': { icon: 'bus', color: '#36A2EB' },
  'အိမ်ခ/မီတာ': { icon: 'home-lightning-bolt', color: '#FFCE56' },
  'အဝတ်အစား': { icon: 'tshirt-crew', color: '#4BC0C0' },
  'ဆေးဝါး': { icon: 'medical-bag', color: '#9966FF' },
  'ဝင်ငွေ': { icon: 'wallet-plus', color: '#48bb78' },
  'အခြား': { icon: 'dots-horizontal-circle', color: '#FF9F40' },
};

export default function FamilyBudgetApp() {
  const [transactions, setTransactions] = useState<any[]>([]);
  const [currentScreen, setCurrentScreen] = useState<'dashboard' | 'report'>('dashboard');
  const [viewMode, setViewMode] = useState<'all' | 'daily' | 'weekly' | 'monthly'>('all');
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);

  // Form States
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('အစားအသောက်');
  const [type, setType] = useState<'income' | 'expense'>('expense');
  const [selectedMember, setSelectedMember] = useState(FAMILY_MEMBERS[0]);
  const [entryDate, setEntryDate] = useState(new Date());
  const [showEntryDatePicker, setShowEntryDatePicker] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Report States
  const [reportMonth, setReportMonth] = useState(new Date());
  const [budgetLimit, setBudgetLimit] = useState(0);
  const [budgetModalVisible, setBudgetModalVisible] = useState(false);
  const [newBudget, setNewBudget] = useState('');

  // Fetch Transactions
  useEffect(() => {
    const q = query(collection(db, "transactions"), orderBy("date", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setTransactions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    }, (error) => Alert.alert("Database Error", error.message));
    return () => unsubscribe();
  }, []);

  // Fetch Budget
  useEffect(() => {
    const fetchBudget = async () => {
      const monthKey = format(reportMonth, 'yyyy-MM');
      const budgetDoc = await getDoc(doc(db, "budgets", monthKey));
      if (budgetDoc.exists()) setBudgetLimit(budgetDoc.data().limit);
      else setBudgetLimit(0);
    };
    fetchBudget();
  }, [reportMonth]);

  // Handlers
  const handleSave = async () => {
    if (!amount || isNaN(parseFloat(amount))) return Alert.alert("Error", "ပမာဏ မှန်ကန်စွာထည့်ပါ");
    setLoading(true);
    try {
      const payload = { 
        amount: parseFloat(amount), 
        category: type === 'expense' ? category : 'ဝင်ငွေ', 
        type, memberName: selectedMember, 
        date: Timestamp.fromDate(entryDate), familyId: "FAM_001" 
      };
      if (editingId) await updateDoc(doc(db, "transactions", editingId), payload);
      else await addDoc(collection(db, "transactions"), payload);
      closeModal();
    } catch (e: any) { Alert.alert("Error", e.message); } finally { setLoading(false); }
  };

  const saveBudget = async () => {
    const monthKey = format(reportMonth, 'yyyy-MM');
    const limit = parseFloat(newBudget) || 0;
    try {
      await setDoc(doc(db, "budgets", monthKey), { limit });
      setBudgetLimit(limit);
      setBudgetModalVisible(false);
      setNewBudget('');
    } catch (e) { Alert.alert("Error", "Budget save failed"); }
  };

  const closeModal = () => { setModalVisible(false); setEditingId(null); setAmount(''); setEntryDate(new Date()); };

  // Logic for Dashboard
  const filteredData = useMemo(() => {
    return transactions.filter(t => {
      const tDate = t.date.toDate();
      if (viewMode === 'all') return true;
      if (viewMode === 'daily') return isSameDay(tDate, selectedDate);
      if (viewMode === 'weekly') return isWithinInterval(tDate, { start: startOfWeek(selectedDate), end: endOfWeek(selectedDate) });
      if (viewMode === 'monthly') return isWithinInterval(tDate, { start: startOfMonth(selectedDate), end: endOfMonth(selectedDate) });
      return true;
    });
  }, [transactions, viewMode, selectedDate]);

  const totalInc = filteredData.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExp = filteredData.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  const dashboardChartData = useMemo(() => {
    return Object.keys(CATEGORIES).filter(c => c !== 'ဝင်ငွေ').map(cat => {
      const sum = filteredData.filter(t => t.category === cat && t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      return { name: cat, population: sum, color: CATEGORIES[cat].color, legendFontColor: "#7f8c8d", legendFontSize: 11 };
    }).filter(c => c.population > 0);
  }, [filteredData]);

  // Logic for Report Screen
  const reportData = useMemo(() => {
    const start = startOfMonth(reportMonth);
    const end = endOfMonth(reportMonth);
    return transactions.filter(t => isWithinInterval(t.date.toDate(), { start, end }));
  }, [transactions, reportMonth]);

  const reportSummary = useMemo(() => {
    const exp = reportData.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const catLabels = Object.keys(CATEGORIES).filter(c => c !== 'ဝင်ငွေ');
    const catValues = catLabels.map(cat => reportData.filter(t => t.category === cat && t.type === 'expense').reduce((s, t) => s + t.amount, 0));
    const memberSummary = FAMILY_MEMBERS.map(m => ({ name: m, spent: reportData.filter(t => t.memberName === m && t.type === 'expense').reduce((s, t) => s + t.amount, 0) }));
    return { exp, catLabels, catValues, memberSummary };
  }, [reportData]);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerSubtitle}>{format(new Date(), 'EEEE, dd MMM')}</Text>
          <Text style={styles.headerTitle}>{currentScreen === 'dashboard' ? 'Budget Pro' : 'Analysis'}</Text>
        </View>
        <View style={styles.navGroup}>
          <TouchableOpacity onPress={() => setCurrentScreen('dashboard')} style={[styles.navBtn, currentScreen === 'dashboard' && styles.activeNav]}>
            <MaterialCommunityIcons name="view-dashboard" size={22} color="white" />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setCurrentScreen('report')} style={[styles.navBtn, currentScreen === 'report' && styles.activeNav]}>
            <MaterialCommunityIcons name="file-chart" size={22} color="white" />
          </TouchableOpacity>
        </View>
      </View>

      {currentScreen === 'dashboard' ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
          {/* Summary */}
          <View style={styles.summaryRow}>
            <View style={[styles.sumCard, { borderLeftColor: '#38b2ac' }]}>
              <Text style={styles.sumLabel}>ဝင်ငွေ</Text>
              <Text style={[styles.sumAmt, { color: '#38b2ac' }]}>+ {totalInc.toLocaleString()}</Text>
            </View>
            <View style={[styles.sumCard, { borderLeftColor: '#f56565' }]}>
              <Text style={styles.sumLabel}>ထွက်ငွေ</Text>
              <Text style={[styles.sumAmt, { color: '#f56565' }]}>- {totalExp.toLocaleString()}</Text>
            </View>
          </View>

          {/* Time Filter */}
          <View style={styles.tabContainer}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBar}>
              {['all', 'daily', 'weekly', 'monthly'].map((m: any) => (
                <TouchableOpacity key={m} onPress={() => setViewMode(m)} style={[styles.tab, viewMode === m && styles.activeTab]}>
                  <Text style={[styles.tabLabel, viewMode === m && { color: 'white' }]}>{m.toUpperCase()}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* Pie Chart */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{viewMode.toUpperCase()} အသုံးစရိတ် Chart</Text>
            {dashboardChartData.length > 0 ? (
              <PieChart data={dashboardChartData} width={screenWidth - 40} height={200} chartConfig={{ color: (o = 1) => `rgba(0,0,0,${o})` }} accessor="population" backgroundColor="transparent" paddingLeft="15" absolute />
            ) : <Text style={styles.noDataText}>စာရင်းမရှိသေးပါ</Text>}
          </View>

          {/* History */}
          <View style={{ padding: 20 }}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>မှတ်တမ်းများ ({filteredData.length})</Text>
              <TouchableOpacity onPress={() => setShowDatePicker(true)}><Text style={styles.datePickerLink}>{format(selectedDate, 'dd MMM')}</Text></TouchableOpacity>
            </View>
            {filteredData.map(item => (
              <View key={item.id} style={styles.itemRow}>
                <TouchableOpacity style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }} onPress={() => { setEditingId(item.id); setAmount(item.amount.toString()); setType(item.type); setCategory(item.category); setSelectedMember(item.memberName); setEntryDate(item.date.toDate()); setModalVisible(true); }}>
                  <View style={[styles.iconCircleLarge, { backgroundColor: CATEGORIES[item.category]?.color + '20' }]}><MaterialCommunityIcons name={CATEGORIES[item.category]?.icon} size={24} color={CATEGORIES[item.category]?.color} /></View>
                  <View style={{ flex: 1, marginLeft: 15 }}>
                    <Text style={styles.itemCatText}>{item.category}</Text>
                    <Text style={styles.itemSubText}>{item.memberName} • {format(item.date.toDate(), 'dd MMM')}</Text>
                  </View>
                  <Text style={[styles.itemAmtText, { color: item.type === 'income' ? '#38b2ac' : '#e53e3e' }]}>{item.amount.toLocaleString()}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => Alert.alert("ဖျက်မည်", "သေချာလား?", [{ text: "Cancel" }, { text: "ဖျက်မည်", onPress: () => deleteDoc(doc(db, "transactions", item.id)) }])} style={{ marginLeft: 10 }}><MaterialCommunityIcons name="trash-can-outline" size={20} color="#cbd5e0" /></TouchableOpacity>
              </View>
            ))}
          </View>
        </ScrollView>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
          {/* Month Selector */}
          <View style={styles.reportMonthSelector}>
            <TouchableOpacity onPress={() => setReportMonth(subMonths(reportMonth, 1))}><MaterialCommunityIcons name="chevron-left" size={32} color="#6200ee" /></TouchableOpacity>
            <Text style={styles.reportMonthText}>{format(reportMonth, 'MMMM yyyy')}</Text>
            <TouchableOpacity onPress={() => setReportMonth(addMonths(reportMonth, 1))}><MaterialCommunityIcons name="chevron-right" size={32} color="#6200ee" /></TouchableOpacity>
          </View>

          {/* Budget Progress Card */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}><Text style={styles.cardTitle}>Monthly Budget</Text><TouchableOpacity onPress={() => setBudgetModalVisible(true)}><Text style={styles.datePickerLink}>Set</Text></TouchableOpacity></View>
            <Text style={styles.budgetAmtText}>{reportSummary.exp.toLocaleString()} / <Text style={{ color: '#a0aec0' }}>{budgetLimit.toLocaleString()} Ks</Text></Text>
            <View style={styles.progressBarBg}><View style={[styles.progressBarFill, { width: `${Math.min((reportSummary.exp / (budgetLimit || 1)) * 100, 100)}%`, backgroundColor: (reportSummary.exp / (budgetLimit || 1)) > 0.9 ? '#e53e3e' : '#6200ee' }]} /></View>
          </View>

          {/* Category Bar Chart Analysis */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Category Analysis</Text>
            {reportSummary.catValues.some(v => v > 0) ? (
              <BarChart
                data={{ labels: reportSummary.catLabels.map(l => l.substring(0, 4)), datasets: [{ data: reportSummary.catValues }] }}
                width={screenWidth - 80} height={220} yAxisLabel="" yAxisSuffix="K"
                chartConfig={{ backgroundGradientFrom: "#fff", backgroundGradientTo: "#fff", color: (o = 1) => `rgba(98, 0, 238, ${o})`, labelColor: (o = 1) => `#333`, barPercentage: 0.6 }}
                verticalLabelRotation={0} style={{ borderRadius: 16 }}
              />
            ) : <Text style={styles.noDataText}>အချက်အလက်မရှိပါ</Text>}
          </View>

          {/* Member List */}
          <View style={{ paddingHorizontal: 20 }}>
            <Text style={styles.sectionTitle}>မိသားစုဝင်အလိုက် သုံးစွဲမှု</Text>
            {reportSummary.memberSummary.map(m => (
              <View key={m.name} style={styles.itemRow}>
                <MaterialCommunityIcons name="account-circle" size={32} color="#6200ee" />
                <Text style={{ flex: 1, marginLeft: 15, fontWeight: '700', color: '#2d3748' }}>{m.name}</Text>
                <Text style={{ fontWeight: '800', color: '#2d3748' }}>{m.spent.toLocaleString()} Ks</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      )}

      {/* FAB */}
      <TouchableOpacity style={styles.fab} onPress={() => { setEditingId(null); setAmount(''); setEntryDate(new Date()); setModalVisible(true); }}>
        <MaterialCommunityIcons name="plus" size={30} color="white" />
      </TouchableOpacity>

      {/* Entry Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.overlay}>
          <View style={styles.modalBody}>
            <View style={styles.modalHeader}><Text style={styles.modalTitle}>{editingId ? 'ပြင်ရန်' : 'စာရင်းအသစ်'}</Text><TouchableOpacity onPress={closeModal}><MaterialCommunityIcons name="close" size={24} color="#a0aec0" /></TouchableOpacity></View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <TouchableOpacity onPress={() => setShowEntryDatePicker(true)} style={styles.modalDateBtn}><MaterialCommunityIcons name="calendar-edit" size={20} color="#6200ee" /><Text style={styles.modalDateText}>ရက်စွဲ: {format(entryDate, 'dd MMM yyyy')}</Text></TouchableOpacity>
              <View style={styles.memberGrid}>{FAMILY_MEMBERS.map(m => (<TouchableOpacity key={m} onPress={() => setSelectedMember(m)} style={[styles.memberChip, selectedMember === m && styles.activeMemberChip]}><Text style={[styles.memberChipText, selectedMember === m && { color: 'white' }]}>{m}</Text></TouchableOpacity>))}</View>
              <View style={styles.modalTypeRow}>
                <TouchableOpacity onPress={() => setType('income')} style={[styles.typeBtn, type === 'income' && { backgroundColor: '#38b2ac', borderColor: '#38b2ac' }]}><Text style={type === 'income' && { color: 'white' }}>ဝင်ငွေ</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => setType('expense')} style={[styles.typeBtn, type === 'expense' && { backgroundColor: '#e53e3e', borderColor: '#e53e3e' }]}><Text style={type === 'expense' && { color: 'white' }}>ထွက်ငွေ</Text></TouchableOpacity>
              </View>
              {type === 'expense' && (
                <View style={styles.catGrid}>{Object.keys(CATEGORIES).filter(c => c !== 'ဝင်ငွေ').map(cat => (
                  <TouchableOpacity key={cat} onPress={() => setCategory(cat)} style={[styles.catItem, category === cat && styles.activeCatItem]}>
                    <View style={[styles.catIconCircle, { backgroundColor: CATEGORIES[cat].color }, category !== cat && { opacity: 0.3 }]}><MaterialCommunityIcons name={CATEGORIES[cat].icon} size={20} color="white" /></View>
                    <Text style={styles.catText}>{cat}</Text>
                  </TouchableOpacity>
                ))}</View>
              )}
              <TextInput placeholder="0 Ks" style={styles.largeInput} keyboardType="numeric" value={amount} onChangeText={setAmount} autoFocus />
              <TouchableOpacity onPress={handleSave} disabled={loading} style={styles.saveBtn}>{loading ? <ActivityIndicator color="white" /> : <Text style={styles.saveBtnText}>သိမ်းဆည်းမည်</Text>}</TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Set Budget Modal */}
      <Modal visible={budgetModalVisible} transparent animationType="fade">
        <View style={[styles.overlay, { justifyContent: 'center' }]}><View style={[styles.modalBody, { borderRadius: 25, margin: 20, maxHeight: 300 }]}><Text style={styles.modalTitle}>Set Budget</Text><TextInput placeholder="Ks" style={styles.largeInput} keyboardType="numeric" onChangeText={setNewBudget} /><TouchableOpacity onPress={saveBudget} style={styles.saveBtn}><Text style={{ color: 'white' }}>Save</Text></TouchableOpacity></View></View>
      </Modal>

      {showEntryDatePicker && <DateTimePicker value={entryDate} mode="date" onChange={(e, d) => { setShowEntryDatePicker(false); if (d) setEntryDate(d); }} />}
      {showDatePicker && <DateTimePicker value={selectedDate} mode="date" onChange={(e, d) => { setShowDatePicker(false); if (d) setSelectedDate(d); }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f7fafc' },
  header: { backgroundColor: '#6200ee', paddingTop: 60, paddingBottom: 45, paddingHorizontal: 25, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomLeftRadius: 45, borderBottomRightRadius: 45, zIndex: 1 },
  headerTitle: { color: 'white', fontSize: 22, fontWeight: '800' },
  headerSubtitle: { color: '#b299ff', fontSize: 12, marginBottom: 2 },
  navGroup: { flexDirection: 'row', backgroundColor: '#5200cc', borderRadius: 15, padding: 4 },
  navBtn: { padding: 8, borderRadius: 12 },
  activeNav: { backgroundColor: '#6200ee', elevation: 4 },
  summaryRow: { flexDirection: 'row', paddingHorizontal: 20, marginTop: 5, justifyContent: 'space-between', zIndex: 10 },
  sumCard: { width: '48%', padding: 18, borderRadius: 25, backgroundColor: 'white', elevation: 8, borderLeftWidth: 6 },
  sumLabel: { fontSize: 11, color: '#718096', fontWeight: '600' },
  sumAmt: { fontSize: 16, fontWeight: '800', marginTop: 4 },
  tabContainer: { marginVertical: 20 },
  tabBar: { paddingHorizontal: 20 },
  tab: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 22, backgroundColor: 'white', marginRight: 10, borderWidth: 1, borderColor: '#edf2f7' },
  activeTab: { backgroundColor: '#6200ee', borderColor: '#6200ee' },
  tabLabel: { fontSize: 11, fontWeight: '700', color: '#718096' },
  card: { backgroundColor: 'white', marginHorizontal: 20, padding: 25, borderRadius: 30, elevation: 4, marginBottom: 20, alignItems: 'center' },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#2d3748', marginBottom: 15 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginBottom: 15 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#2d3748' },
  datePickerLink: { color: '#6200ee', fontWeight: '800' },
  itemRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'white', padding: 18, borderRadius: 25, marginBottom: 12, elevation: 2 },
  iconCircleLarge: { width: 52, height: 52, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  itemCatText: { fontSize: 16, fontWeight: '700', color: '#2d3748' },
  itemSubText: { fontSize: 12, color: '#a0aec0', marginTop: 3 },
  itemAmtText: { fontSize: 17, fontWeight: '800' },
  fab: { position: 'absolute', bottom: 35, right: 25, backgroundColor: '#6200ee', width: 60, height: 60, borderRadius: 20, justifyContent: 'center', alignItems: 'center', elevation: 10 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalBody: { backgroundColor: 'white', borderTopLeftRadius: 40, borderTopRightRadius: 40, padding: 25, maxHeight: '92%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: '#2d3748' },
  modalDateBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3f0ff', padding: 14, borderRadius: 18, marginBottom: 20 },
  modalDateText: { marginLeft: 10, color: '#6200ee', fontWeight: '700', fontSize: 15 },
  memberGrid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 20 },
  memberChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: '#edf2f7', marginRight: 8, marginBottom: 8 },
  activeMemberChip: { backgroundColor: '#6200ee', borderColor: '#6200ee' },
  memberChipText: { fontSize: 13, fontWeight: '600' },
  modalTypeRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 25 },
  typeBtn: { width: '48%', padding: 14, borderRadius: 18, borderWidth: 1, borderColor: '#edf2f7', alignItems: 'center' },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 20 },
  catItem: { width: '23%', alignItems: 'center', marginBottom: 15 },
  catIconCircle: { width: 42, height: 42, borderRadius: 21, justifyContent: 'center', alignItems: 'center', marginBottom: 6 },
  catText: { fontSize: 9, color: '#718096', textAlign: 'center' },
  largeInput: { fontSize: 32, fontWeight: '800', color: '#2d3748', textAlign: 'center', paddingVertical: 15, borderBottomWidth: 2, borderBottomColor: '#edf2f7', marginBottom: 25 },
  saveBtn: { backgroundColor: '#6200ee', padding: 20, borderRadius: 22, alignItems: 'center' },
  saveBtnText: { color: 'white', fontSize: 16, fontWeight: '800' },
  reportMonthSelector: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 25 },
  reportMonthText: { fontSize: 20, fontWeight: '800', color: '#2d3748' },
  budgetAmtText: { fontSize: 22, fontWeight: '800', color: '#2d3748', marginBottom: 15 },
  progressBarBg: { height: 10, backgroundColor: '#edf2f7', borderRadius: 5, overflow: 'hidden' },
  progressBarFill: { height: '100%', borderRadius: 5 },
  noDataText: { color: '#a0aec0', padding: 20 }
});

