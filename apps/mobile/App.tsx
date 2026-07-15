import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Alert,
  ActivityIndicator
} from 'react-native';
import * as Location from 'expo-location';
import {
  initDb,
  saveLocalSale,
  getLocalSales,
  saveLocalPurchase,
  getLocalPurchases,
  saveLocalExpense,
  getLocalExpenses,
  saveLocalAttendance,
  getLocalAttendance,
  addMutationToQueue,
  getMutationsQueue
} from './src/utils/sqlite';
import { syncWithServer } from './src/utils/sync';
import { startBackgroundLocationTracking, stopBackgroundLocationTracking } from './src/utils/location';

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);

  // Form states
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  // Sync state
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  // Check-in state
  const [checkedIn, setCheckedIn] = useState(false);
  const [checkInTime, setCheckInTime] = useState<string | null>(null);

  // Ledger form states
  const [brand, setBrand] = useState('');
  const [sku, setSku] = useState('');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [type, setType] = useState<'PRIMARY' | 'SECONDARY'>('PRIMARY');

  // Expense form states
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('');
  const [expenseDesc, setExpenseDesc] = useState('');
  const [receiptImage, setReceiptImage] = useState<string | null>(null);

  // List states for local UI
  const [sales, setSales] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);

  useEffect(() => {
    initDb()
      .then(() => {
        setDbReady(true);
        loadLocalData();
      })
      .catch((err) => Alert.alert('DB Error', 'Failed to initialize SQLite.'));
  }, []);

  const loadLocalData = async () => {
    try {
      const s = await getLocalSales();
      const p = await getLocalPurchases();
      const e = await getLocalExpenses();
      const a = await getLocalAttendance();
      const q = await getMutationsQueue();

      setSales(s);
      setPurchases(p);
      setExpenses(e);
      setAttendance(a);
      setPendingCount(q.length);

      // Check if checked in today
      const todayStr = new Date().toISOString().split('T')[0];
      const todayLog = a.find((log) => log.date === todayStr);
      if (todayLog) {
        setCheckInTime(todayLog.checkInTime);
        setCheckedIn(!todayLog.checkOutTime);
      } else {
        setCheckedIn(false);
        setCheckInTime(null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleLogin = async () => {
    if (!username || !password) {
      Alert.alert('Validation Error', 'Fill all credentials.');
      return;
    }
    setLoginLoading(true);
    try {
      const res = await fetch('http://localhost:5001/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Login failed');

      setToken(data.token);
      setUser(data.user);
    } catch (err: any) {
      Alert.alert('Login failed', err.message || 'Cannot reach API. Working offline? Try autofill or check dev server.');
      // Offline fallback mock user logic to let user test UI offline!
      if (username === 'salesperson1' || username === 'purchaser1') {
        const mockUser = {
          id: '65f24d084dcf8f7aa9546059',
          username,
          role: username === 'salesperson1' ? 'SALESPERSON' : 'PURCHASER',
          baseSalary: 45000,
        };
        setUser(mockUser);
        setToken('offline_token_mock');
        Alert.alert('Offline Mode Activated', 'Continuing with local cached session.');
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const handleCheckIn = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location permissions are required to check in.');
        return;
      }

      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const todayStr = new Date().toISOString().split('T')[0];
      const nowStr = new Date().toISOString();

      const attendanceRecord = {
        date: todayStr,
        checkInTime: nowStr,
        checkOutTime: null,
        gpsCheckIn: { latitude: loc.coords.latitude, longitude: loc.coords.longitude },
        gpsCheckOut: null,
      };

      // Save locally
      await saveLocalAttendance(attendanceRecord, 0);

      // Queue sync mutation
      const localUuid = `ATT-${todayStr}`;
      await addMutationToQueue(localUuid, 'CREATE', 'attendance', attendanceRecord);

      // Start background updates
      await startBackgroundLocationTracking();

      setCheckedIn(true);
      setCheckInTime(nowStr);
      Alert.alert('Checked In', 'GPS coordinate recorded. Background location active.');
      loadLocalData();
    } catch (e: any) {
      Alert.alert('Error checking in', e.message);
    }
  };

  const handleCheckOut = async () => {
    try {
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const todayStr = new Date().toISOString().split('T')[0];
      const nowStr = new Date().toISOString();

      const todayLog = attendance.find((log) => log.date === todayStr);
      if (!todayLog) return;

      const updatedRecord = {
        ...todayLog,
        checkOutTime: nowStr,
        gpsCheckOut: { latitude: loc.coords.latitude, longitude: loc.coords.longitude },
      };

      // Save locally
      await saveLocalAttendance(updatedRecord, 0);

      // Queue sync mutation
      const localUuid = `ATT-${todayStr}`;
      await addMutationToQueue(localUuid, 'UPDATE', 'attendance', updatedRecord);

      // Stop background tracking
      await stopBackgroundLocationTracking();

      setCheckedIn(false);
      Alert.alert('Checked Out', 'Departure check-out logged successfully.');
      loadLocalData();
    } catch (e: any) {
      Alert.alert('Error checking out', e.message);
    }
  };

  const handleAddLedger = async () => {
    if (!brand || !sku || !quantity || !price) {
      Alert.alert('Validation Error', 'Fill all fields.');
      return;
    }

    try {
      const id = 'TX-' + Math.random().toString(36).substr(2, 9).toUpperCase();
      const payload = {
        id,
        brand,
        sku,
        quantity: parseInt(quantity),
        price: parseFloat(price),
        type,
        date: new Date().toISOString(),
        version: 1,
      };

      if (user.role === 'SALESPERSON') {
        await saveLocalSale(payload, 0);
        await addMutationToQueue(id, 'CREATE', 'sales', payload, 1);
      } else {
        await saveLocalPurchase(payload, 0);
        await addMutationToQueue(id, 'CREATE', 'purchases', payload, 1);
      }

      setBrand('');
      setSku('');
      setQuantity('');
      setPrice('');
      Alert.alert('Record Queued', 'Saved to local SQLite database. Pending synchronization.');
      loadLocalData();
    } catch (e) {
      Alert.alert('Error', 'Failed to save transaction.');
    }
  };

  const handleAddExpense = async () => {
    if (!expenseAmount || !expenseCategory) {
      Alert.alert('Validation Error', 'Amount and Category are required.');
      return;
    }

    try {
      const id = 'EXP-' + Math.random().toString(36).substr(2, 9).toUpperCase();
      
      // Client-side image compression stub:
      // In a real app we'd call ExpoImageManipulator to compress the image.
      // Here we store a dummy path reference and document the strategy.
      const compressedReceiptPath = receiptImage ? 'uploads/receipt_compressed_' + Date.now() + '.jpg' : null;

      const payload = {
        id,
        amount: parseFloat(expenseAmount),
        category: expenseCategory,
        description: expenseDesc,
        receiptUrl: compressedReceiptPath,
        status: 'PENDING',
        version: 1,
      };

      await saveLocalExpense(payload, 0);
      await addMutationToQueue(id, 'CREATE', 'expenses', payload, 1);

      setExpenseAmount('');
      setExpenseCategory('');
      setExpenseDesc('');
      setReceiptImage(null);
      Alert.alert('Expense Queued', 'Claim saved locally. Will sync on connection.');
      loadLocalData();
    } catch (e) {
      Alert.alert('Error', 'Failed to save expense claim.');
    }
  };

  const triggerSync = async () => {
    if (!token || token === 'offline_token_mock') {
      Alert.alert('Sync Blocked', 'You must be logged in online to synchronize data.');
      return;
    }
    setSyncing(true);
    const report = await syncWithServer(token);
    setSyncing(false);

    if (report.success) {
      Alert.alert(
        'Sync Complete',
        `Successfully uploaded ${report.syncedCount} records. Conflicts encountered: ${report.conflicts.length}`
      );
      loadLocalData();
    } else {
      Alert.alert('Sync Failed', report.error || 'Server error.');
    }
  };

  const handleSimulateReceipt = () => {
    setReceiptImage('assets/receipt_camera_capture_mock.png');
    Alert.alert('Receipt Captured', 'Mock receipt image added and compressed client-side.');
  };

  if (!dbReady) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#1f6feb" />
        <Text style={styles.text}>Preparing local SQLite database...</Text>
      </View>
    );
  }

  if (!user) {
    return (
      <View style={styles.container}>
        <View style={styles.loginCard}>
          <Text style={styles.title}>Field Team Application</Text>
          <Text style={styles.subtitle}>Smart Sales & Workforce Mobile Client</Text>

          <TextInput
            style={styles.input}
            placeholder="Username (e.g. salesperson1)"
            placeholderTextColor="#8b949e"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
          />
          <TextInput
            style={styles.input}
            placeholder="Password (password123)"
            placeholderTextColor="#8b949e"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />

          <TouchableOpacity style={styles.button} onPress={handleLogin}>
            {loginLoading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Sign In</Text>}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeContainer}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        
        {/* Header Section */}
        <View style={styles.header}>
          <Text style={styles.headerText}>Hi, {user.username}</Text>
          <Text style={styles.subtext}>Role: {user.role} | Base: ${user.baseSalary}</Text>
        </View>

        {/* Sync Console */}
        <View style={styles.syncConsole}>
          <Text style={styles.consoleTitle}>Sync Monitor ({pendingCount} pending queue items)</Text>
          <TouchableOpacity style={styles.syncButton} onPress={triggerSync}>
            {syncing ? <ActivityIndicator color="#fff" /> : <Text style={styles.syncText}>Push & Replay Sync Queue</Text>}
          </TouchableOpacity>
        </View>

        {/* Check In / Out console */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>GPS Attendance Check-In</Text>
          <Text style={styles.subtext}>
            {checkedIn ? `Checked In today at ${new Date(checkInTime!).toLocaleTimeString()}` : 'Currently Checked Out'}
          </Text>
          <View style={styles.row}>
            <TouchableOpacity
              style={[styles.actionBtn, checkedIn && styles.disabledBtn]}
              onPress={handleCheckIn}
              disabled={checkedIn}
            >
              <Text style={styles.btnText}>Check-In</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, styles.redBtn, !checkedIn && styles.disabledBtn]}
              onPress={handleCheckOut}
              disabled={!checkedIn}
            >
              <Text style={styles.btnText}>Check-Out</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Transaction entries */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Log {user.role === 'SALESPERSON' ? 'Sales Ledger' : 'Purchase Ledger'}</Text>
          
          <TextInput style={styles.input} placeholder="Brand" placeholderTextColor="#8b949e" value={brand} onChangeText={setBrand} />
          <TextInput style={styles.input} placeholder="SKU" placeholderTextColor="#8b949e" value={sku} onChangeText={setSku} />
          <TextInput style={styles.input} placeholder="Quantity" placeholderTextColor="#8b949e" keyboardType="numeric" value={quantity} onChangeText={setQuantity} />
          <TextInput style={styles.input} placeholder="Price ($)" placeholderTextColor="#8b949e" keyboardType="numeric" value={price} onChangeText={setPrice} />

          {user.role === 'SALESPERSON' && (
            <View style={styles.row}>
              <TouchableOpacity
                style={[styles.typeBtn, type === 'PRIMARY' && styles.activeTypeBtn]}
                onPress={() => setType('PRIMARY')}
              >
                <Text style={styles.btnText}>Primary</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.typeBtn, type === 'SECONDARY' && styles.activeTypeBtn]}
                onPress={() => setType('SECONDARY')}
              >
                <Text style={styles.btnText}>Secondary</Text>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity style={styles.button} onPress={handleAddLedger}>
            <Text style={styles.buttonText}>Record Transaction Offline</Text>
          </TouchableOpacity>
        </View>

        {/* Expenses claims */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>File TA/DA Expense Claim</Text>
          <TextInput style={styles.input} placeholder="Amount ($)" placeholderTextColor="#8b949e" keyboardType="numeric" value={expenseAmount} onChangeText={setExpenseAmount} />
          <TextInput style={styles.input} placeholder="Category (e.g. Fuel, Lodging)" placeholderTextColor="#8b949e" value={expenseCategory} onChangeText={setExpenseCategory} />
          <TextInput style={styles.input} placeholder="Description notes" placeholderTextColor="#8b949e" value={expenseDesc} onChangeText={setExpenseDesc} />

          <TouchableOpacity style={styles.outlineBtn} onPress={handleSimulateReceipt}>
            <Text style={styles.outlineBtnText}>
              {receiptImage ? 'Receipt Captured ✓' : 'Capture Receipt Receipt'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.button} onPress={handleAddExpense}>
            <Text style={styles.buttonText}>Queue Claim Submission</Text>
          </TouchableOpacity>
        </View>

        {/* Local database lists preview */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Local Ledger (Sync Cache View)</Text>
          
          {user.role === 'SALESPERSON' ? (
            sales.length === 0 ? <Text style={styles.subtext}>No sales recorded offline.</Text> : (
              sales.map((s) => (
                <View key={s.id} style={styles.listItem}>
                  <Text style={styles.listItemText}>{s.brand} - {s.sku} | Qty: {s.quantity}</Text>
                  <Text style={styles.listItemSub}>${s.amount} | {s.synced ? 'Synced ✓' : 'Queued (Offline) ⏳'}</Text>
                </View>
              ))
            )
          ) : (
            purchases.length === 0 ? <Text style={styles.subtext}>No purchases recorded offline.</Text> : (
              purchases.map((p) => (
                <View key={p.id} style={styles.listItem}>
                  <Text style={styles.listItemText}>{p.brand} - {p.sku} | Qty: {p.quantity}</Text>
                  <Text style={styles.listItemSub}>${p.amount} | {p.synced ? 'Synced ✓' : 'Queued (Offline) ⏳'}</Text>
                </View>
              ))
            )
          )}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeContainer: {
    flex: 1,
    backgroundColor: '#0d1117',
  },
  scrollContent: {
    padding: 20,
    gap: 20,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0d1117',
  },
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: '#0d1117',
  },
  loginCard: {
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#30363d',
    borderRadius: 12,
    padding: 30,
    gap: 15,
  },
  title: {
    color: '#f0f6fc',
    fontSize: 22,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  subtitle: {
    color: '#8b949e',
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 10,
  },
  header: {
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#30363d',
    borderRadius: 12,
    padding: 20,
  },
  headerText: {
    color: '#f0f6fc',
    fontSize: 20,
    fontWeight: 'bold',
  },
  syncConsole: {
    backgroundColor: 'rgba(31, 111, 235, 0.1)',
    borderColor: '#1f6feb',
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    gap: 12,
  },
  consoleTitle: {
    color: '#1f6feb',
    fontWeight: 'bold',
    fontSize: 14,
  },
  syncButton: {
    backgroundColor: '#1f6feb',
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  syncText: {
    color: '#fff',
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#161b22',
    borderWidth: 1,
    borderColor: '#30363d',
    borderRadius: 12,
    padding: 20,
    gap: 12,
  },
  cardTitle: {
    color: '#f0f6fc',
    fontSize: 16,
    fontWeight: 'bold',
  },
  input: {
    backgroundColor: '#0d1117',
    borderWidth: 1,
    borderColor: '#30363d',
    color: '#f0f6fc',
    padding: 12,
    borderRadius: 8,
  },
  button: {
    backgroundColor: '#238636',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  buttonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  outlineBtn: {
    borderColor: '#30363d',
    borderWidth: 1,
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  outlineBtnText: {
    color: '#f0f6fc',
  },
  actionBtn: {
    flex: 1,
    backgroundColor: '#1f6feb',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  redBtn: {
    backgroundColor: '#f85149',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  typeBtn: {
    flex: 1,
    borderColor: '#30363d',
    borderWidth: 1,
    padding: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  activeTypeBtn: {
    borderColor: '#1f6feb',
    backgroundColor: 'rgba(31, 111, 235, 0.1)',
  },
  btnText: {
    color: '#fff',
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  subtext: {
    color: '#8b949e',
    fontSize: 12,
  },
  text: {
    color: '#f0f6fc',
    marginTop: 10,
  },
  listItem: {
    borderBottomWidth: 1,
    borderBottomColor: '#30363d',
    paddingVertical: 10,
  },
  listItemText: {
    color: '#f0f6fc',
    fontSize: 14,
  },
  listItemSub: {
    color: '#8b949e',
    fontSize: 11,
    marginTop: 2,
  },
});
