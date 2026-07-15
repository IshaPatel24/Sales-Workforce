import * as SQLite from 'expo-sqlite';

// Open SQLite DB (runs in Expo runtime)
const db = SQLite.openDatabase('sales_workforce.db');

export const initDb = (): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      // 1. Mutations queue table
      tx.executeSql(
        `CREATE TABLE IF NOT EXISTS mutations_queue (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          clientUuid TEXT NOT NULL,
          action TEXT NOT NULL,
          type TEXT NOT NULL,
          payload TEXT NOT NULL,
          timestamp TEXT NOT NULL,
          version INTEGER DEFAULT 1
        );`
      );

      // 2. Local Sales table
      tx.executeSql(
        `CREATE TABLE IF NOT EXISTS local_sales (
          id TEXT PRIMARY KEY,
          brand TEXT NOT NULL,
          sku TEXT NOT NULL,
          quantity INTEGER NOT NULL,
          price REAL NOT NULL,
          amount REAL NOT NULL,
          type TEXT NOT NULL,
          date TEXT NOT NULL,
          version INTEGER DEFAULT 1,
          synced INTEGER DEFAULT 0
        );`
      );

      // 3. Local Purchases table
      tx.executeSql(
        `CREATE TABLE IF NOT EXISTS local_purchases (
          id TEXT PRIMARY KEY,
          brand TEXT NOT NULL,
          sku TEXT NOT NULL,
          quantity INTEGER NOT NULL,
          price REAL NOT NULL,
          amount REAL NOT NULL,
          date TEXT NOT NULL,
          version INTEGER DEFAULT 1,
          synced INTEGER DEFAULT 0
        );`
      );

      // 4. Local Expenses table
      tx.executeSql(
        `CREATE TABLE IF NOT EXISTS local_expenses (
          id TEXT PRIMARY KEY,
          amount REAL NOT NULL,
          category TEXT NOT NULL,
          description TEXT,
          receiptUrl TEXT,
          status TEXT NOT NULL,
          version INTEGER DEFAULT 1,
          synced INTEGER DEFAULT 0
        );`
      );

      // 5. Local Attendance table
      tx.executeSql(
        `CREATE TABLE IF NOT EXISTS local_attendance (
          date TEXT PRIMARY KEY,
          checkInTime TEXT NOT NULL,
          checkOutTime TEXT,
          gpsCheckIn TEXT NOT NULL,
          gpsCheckOut TEXT,
          synced INTEGER DEFAULT 0
        );`
      );
    }, (error) => {
      console.error('SQLite initialization failed:', error);
      reject(error);
    }, () => {
      console.log('SQLite tables initialized successfully.');
      resolve();
    });
  });
};

// Queue a new mutation for background synchronization
export const addMutationToQueue = (
  clientUuid: string,
  action: 'CREATE' | 'UPDATE',
  type: 'sales' | 'purchases' | 'expenses' | 'attendance',
  payload: any,
  version: number = 1
): Promise<void> => {
  return new Promise((resolve, reject) => {
    const payloadStr = JSON.stringify(payload);
    const timestamp = new Date().toISOString();

    db.transaction((tx) => {
      tx.executeSql(
        `INSERT INTO mutations_queue (clientUuid, action, type, payload, timestamp, version) 
         VALUES (?, ?, ?, ?, ?, ?);`,
        [clientUuid, action, type, payloadStr, timestamp, version],
        () => resolve(),
        (_, error) => {
          reject(error);
          return false;
        }
      );
    });
  });
};

export const getMutationsQueue = (): Promise<any[]> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql(
        'SELECT * FROM mutations_queue ORDER BY id ASC;',
        [],
        (_, { rows }) => {
          const arr = [];
          for (let i = 0; i < rows.length; i++) {
            arr.push(rows.item(i));
          }
          resolve(arr);
        },
        (_, error) => {
          reject(error);
          return false;
        }
      );
    });
  });
};

export const deleteMutation = (id: number): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql(
        'DELETE FROM mutations_queue WHERE id = ?;',
        [id],
        () => resolve(),
        (_, error) => {
          reject(error);
          return false;
        }
      );
    });
  });
};

// CRUD operations on Local Sales
export const saveLocalSale = (sale: any, synced = 0): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql(
        `INSERT OR REPLACE INTO local_sales (id, brand, sku, quantity, price, amount, type, date, version, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [sale.id, sale.brand, sale.sku, sale.quantity, sale.price, sale.quantity * sale.price, sale.type, sale.date, sale.version, synced],
        () => resolve(),
        (_, error) => {
          reject(error);
          return false;
        }
      );
    });
  });
};

export const getLocalSales = (): Promise<any[]> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql('SELECT * FROM local_sales ORDER BY date DESC;', [], (_, { rows }) => {
        const arr = [];
        for (let i = 0; i < rows.length; i++) arr.push(rows.item(i));
        resolve(arr);
      }, (_, err) => { reject(err); return false; });
    });
  });
};

// CRUD operations on Local Purchases
export const saveLocalPurchase = (purchase: any, synced = 0): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql(
        `INSERT OR REPLACE INTO local_purchases (id, brand, sku, quantity, price, amount, date, version, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [purchase.id, purchase.brand, purchase.sku, purchase.quantity, purchase.price, purchase.quantity * purchase.price, purchase.date, purchase.version, synced],
        () => resolve(),
        (_, error) => {
          reject(error);
          return false;
        }
      );
    });
  });
};

export const getLocalPurchases = (): Promise<any[]> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql('SELECT * FROM local_purchases ORDER BY date DESC;', [], (_, { rows }) => {
        const arr = [];
        for (let i = 0; i < rows.length; i++) arr.push(rows.item(i));
        resolve(arr);
      }, (_, err) => { reject(err); return false; });
    });
  });
};

// CRUD operations on Local Expenses
export const saveLocalExpense = (expense: any, synced = 0): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql(
        `INSERT OR REPLACE INTO local_expenses (id, amount, category, description, receiptUrl, status, version, synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [expense.id, expense.amount, expense.category, expense.description, expense.receiptUrl, expense.status, expense.version, synced],
        () => resolve(),
        (_, error) => {
          reject(error);
          return false;
        }
      );
    });
  });
};

export const getLocalExpenses = (): Promise<any[]> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql('SELECT * FROM local_expenses ORDER BY id DESC;', [], (_, { rows }) => {
        const arr = [];
        for (let i = 0; i < rows.length; i++) arr.push(rows.item(i));
        resolve(arr);
      }, (_, err) => { reject(err); return false; });
    });
  });
};

// Local Attendance operations
export const saveLocalAttendance = (attendance: any, synced = 0): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql(
        `INSERT OR REPLACE INTO local_attendance (date, checkInTime, checkOutTime, gpsCheckIn, gpsCheckOut, synced)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [
          attendance.date,
          attendance.checkInTime,
          attendance.checkOutTime || null,
          JSON.stringify(attendance.gpsCheckIn),
          attendance.gpsCheckOut ? JSON.stringify(attendance.gpsCheckOut) : null,
          synced
        ],
        () => resolve(),
        (_, error) => {
          reject(error);
          return false;
        }
      );
    });
  });
};

export const getLocalAttendance = (): Promise<any[]> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      tx.executeSql('SELECT * FROM local_attendance ORDER BY date DESC;', [], (_, { rows }) => {
        const arr = [];
        for (let i = 0; i < rows.length; i++) {
          const item = rows.item(i);
          arr.push({
            ...item,
            gpsCheckIn: JSON.parse(item.gpsCheckIn),
            gpsCheckOut: item.gpsCheckOut ? JSON.parse(item.gpsCheckOut) : null,
          });
        }
        resolve(arr);
      }, (_, err) => { reject(err); return false; });
    });
  });
};

export const updateRecordSyncStatus = (
  table: 'local_sales' | 'local_purchases' | 'local_expenses' | 'local_attendance',
  idField: string,
  idVal: string,
  synced: number,
  newVersion?: number
): Promise<void> => {
  return new Promise((resolve, reject) => {
    db.transaction((tx) => {
      const sql = newVersion
        ? `UPDATE ${table} SET synced = ?, version = ? WHERE ${idField} = ?;`
        : `UPDATE ${table} SET synced = ? WHERE ${idField} = ?;`;
      const params = newVersion ? [synced, newVersion, idVal] : [synced, idVal];

      tx.executeSql(
        sql,
        params,
        () => resolve(),
        (_, error) => {
          reject(error);
          return false;
        }
      );
    });
  });
};
