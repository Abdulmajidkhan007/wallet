-- This is an empty migration.
-- bizga hozir kerak buladi - SELECT , setval , pg_get_serial_sequence.  
-- users jadvalini id bugini tuzatish

SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX(id) FROM users));


-- accounts jadvalini id bugini tuzatish

SELECT setval(pg_get_serial_sequence('accounts', 'id'), (SELECT MAX(id) FROM accounts));  


-- transactions jadvalini id bugini tuzatish

SELECT setval(pg_get_serial_sequence('transactions', 'id'), (SELECT MAX(id) FROM transactions));
