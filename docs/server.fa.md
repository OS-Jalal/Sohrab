<div dir="rtl">

# اجرای سهراب روی سرور

سهراب روی سرور شبانه‌روز کار می‌کند و پنل آن از گوشی، تبلت و لپ‌تاپ باز می‌شود.

**پیش از شروع بدانید:** نشست تلگرام شما روی سرور می‌ماند. هر کس به سرور دسترسی مدیر داشته باشد، می‌تواند وارد حسابتان شود. سروری بردارید که به آن اعتماد دارید و رمز پنل را بلند و تازه انتخاب کنید.

## چه لازم دارید

- یک سرور لینوکسی که Docker روی آن نصب است و به تلگرام دسترسی دارد
- یک دامنه یا زیردامنه که رکورد A آن به IP سرور اشاره کند
- پورت‌های ۸۰ و ۴۴۳ باز
- `api_id` و `api_hash` از [my.telegram.org/apps](https://my.telegram.org/apps)

## نصب

</div>

```bash
git clone https://github.com/OS-Jalal/Sohrab.git
cd Sohrab
cp .env.example .env
nano .env
docker compose up -d --build
```

<div dir="rtl">

بعد آدرس `https://دامنه‌ی-شما` را باز کنید، رمز پنل را بزنید و با شماره‌ی تلگرامتان وارد شوید. گواهی HTTPS خودکار گرفته می‌شود.

## نگهداری

</div>

```bash
docker compose logs -f sohrab
```

```bash
git pull && docker compose up -d --build
```

<div dir="rtl">

پشتیبان: پوشه‌ی داده در ولوم `data` است (نشست تلگرام، قانون‌ها و پیام‌ها). این پشتیبان به اندازه‌ی رمز حسابتان حساس است.

برای خروج کامل از تلگرام:

</div>

```bash
docker compose stop sohrab
docker compose run --rm sohrab sohrab logout
```
