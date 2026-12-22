// Conector da Mimaki UJF-3042FX: roda no computador ligado a maquina pelo USB e atende a aba
// Mimaki do sistema Classul em http://127.0.0.1:47042. Converte EPS/PDF e imprime sem o RasterLink.
// O zero da mesa e o canto direito de baixo, como na tela do RasterLink. A maquina recebe as linhas da mais
// longe para a mais perto do zero: a margem vertical vai em branco no fim e a horizontal no comeco da linha.
// Configuracao fixa: 720x1200 dpi, 16 passes, perfil PET F104094, branco 0, primer 100 so onde ha arte.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Collections.Generic;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

interface IPorta
{
    // Grava ate n bytes a partir de pos. Devolve quantos foram aceitos; erro: 0 ok, senao codigo do Windows.
    int Gravar(byte[] dados, int pos, int n, out uint erro);
}

delegate void Aviso(long feito, long total);

class Parado : Exception { }
class Cancelado : Exception { }
class NaoCabe : Exception { public NaoCabe(string m) : base(m) { } }
delegate bool Desistir();

// O que a pessoa escolheu na aba. Medidas em mm; escala 1 = tamanho real; giro no sentido do relogio, depois do espelho.
class Ajustes
{
    public double X, Y, EscalaX = 1, EscalaY = 1, EntreX, EntreY, CorteCima, CorteBaixo, CorteEsq, CorteDir;
    public int Giro, Colunas = 1, Linhas = 1;
    public bool Espelho;

    static double Num(Dictionary<string, string> d, string k, double padrao, double min, double max)
    {
        string t; double v;
        if (!d.TryGetValue(k, out t)) return padrao;
        if (!double.TryParse(t, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out v) || !(v >= min && v <= max))
            throw new Recusa(400, "Confira os ajustes: h\u00e1 um valor fora do limite.");
        return v;
    }

    public static Ajustes Ler(string consulta)
    {
        Dictionary<string, string> d = new Dictionary<string, string>();
        foreach (string p in consulta.Split('&')) { int i = p.IndexOf('='); if (i > 0) d[p.Substring(0, i)] = Uri.UnescapeDataString(p.Substring(i + 1)); }
        Ajustes a = new Ajustes();
        a.X = Num(d, "x", 0, 0, 300); a.Y = Num(d, "y", 0, 0, 420);
        a.EscalaX = Num(d, "escalaX", 1, 0.01, 10); a.EscalaY = Num(d, "escalaY", 1, 0.01, 10);
        a.EntreX = Num(d, "entreX", 0, 0, 300); a.EntreY = Num(d, "entreY", 0, 0, 420);
        a.CorteCima = Num(d, "corteCima", 0, 0, 5000); a.CorteBaixo = Num(d, "corteBaixo", 0, 0, 5000);
        a.CorteEsq = Num(d, "corteEsq", 0, 0, 5000); a.CorteDir = Num(d, "corteDir", 0, 0, 5000);
        double g = Num(d, "giro", 0, 0, 270), c = Num(d, "colunas", 1, 1, 300), l = Num(d, "linhas", 1, 1, 420);
        if (g % 90 != 0 || c != Math.Floor(c) || l != Math.Floor(l)) throw new Recusa(400, "Confira os ajustes: h\u00e1 um valor fora do limite.");
        a.Giro = (int)g; a.Colunas = (int)c; a.Linhas = (int)l; a.Espelho = Num(d, "espelho", 0, 0, 1) == 1;
        return a;
    }

    public bool Deitado { get { return Giro == 90 || Giro == 270; } }

    public string Json()
    {
        return "{\"x\":" + Servico.N(X) + ",\"y\":" + Servico.N(Y) + ",\"escalaX\":" + Servico.N(EscalaX) + ",\"escalaY\":" + Servico.N(EscalaY)
            + ",\"giro\":" + Giro + ",\"espelho\":" + (Espelho ? "1" : "0") + ",\"colunas\":" + Colunas + ",\"linhas\":" + Linhas
            + ",\"entreX\":" + Servico.N(EntreX) + ",\"entreY\":" + Servico.N(EntreY) + ",\"corteCima\":" + Servico.N(CorteCima)
            + ",\"corteBaixo\":" + Servico.N(CorteBaixo) + ",\"corteEsq\":" + Servico.N(CorteEsq) + ",\"corteDir\":" + Servico.N(CorteDir) + "}";
    }
}

static class Envio
{
    public const uint TEMPO = 0xE0080001, OCUPADO = 0xE0080002;
    public const int BLOCO = 65536;
    public static int Pausa = 100;
    public static volatile bool Parar;

    // Em demora ou "ocupado", avanca o que foi aceito e tenta o resto (como o RasterLink).
    public static void Tudo(IPorta p, Stream arq, long total, Aviso aviso)
    {
        byte[] b = new byte[BLOCO];
        long feito = 0;
        while (feito < total)
        {
            int n = 0, r;
            while (n < b.Length && (r = arq.Read(b, n, b.Length - n)) > 0) n += r;
            if (n == 0) throw new Exception("O arquivo convertido acabou antes da hora.");
            int pos = 0;
            while (pos < n)
            {
                if (Parar) throw new Parado();
                uint erro;
                int k = p.Gravar(b, pos, n - pos, out erro);
                if (k < 0 || k > n - pos) throw new Exception("Resposta inesperada do driver USB.");
                pos += k; feito += k;
                if (erro != 0 && erro != TEMPO && erro != OCUPADO)
                    throw new Exception("Falha no envio. Erro 0x" + erro.ToString("x") + ", " + feito + " de " + total + " bytes.");
                aviso(feito, total);
                if (erro != 0 || k == 0) Thread.Sleep(Pausa);
            }
        }
    }
}

class Trabalho
{
    public string Arquivo;                 // arquivo pronto para a maquina
    public double LargMm, AltMm;           // uma peca, ja com escala, giro e corte
    public double ArteL, ArteA;             // a arte inteira em 100%
    public double FolhaL, FolhaA;          // da margem ate a ultima copia, contando do zero da mesa
    public long[] Pontos = new long[5];    // C M Y K primer
}

// Le linhas de um TIFF CMYK de 8 bits sem compressao, como o Ghostscript grava.
class TiffCmyk : IDisposable
{
    public int Larg, Alt;
    FileStream f; BinaryReader r; long[] faixa; int porFaixa;

    public TiffCmyk(string nome)
    {
        f = new FileStream(nome, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20);
        r = new BinaryReader(f);
        if (r.ReadUInt16() != 0x4949 || r.ReadUInt16() != 42) throw new Exception("Imagem convertida em formato inesperado.");
        f.Position = r.ReadUInt32();
        int n = r.ReadUInt16(), comp = 0, amostras = 0;
        long ifd = f.Position;
        for (int i = 0; i < n; i++)
        {
            f.Position = ifd + 12 * i;
            int tag = r.ReadUInt16(), tipo = r.ReadUInt16(); int qt = (int)r.ReadUInt32();
            long v = f.Position; uint valor = tipo == 3 ? r.ReadUInt16() : r.ReadUInt32();
            if (tag == 256) Larg = (int)valor;
            else if (tag == 257) Alt = (int)valor;
            else if (tag == 259) comp = (int)valor;
            else if (tag == 277) amostras = (int)valor;
            else if (tag == 278) porFaixa = (int)valor;
            else if (tag == 273)
            {
                faixa = new long[qt];
                f.Position = v;
                if (qt * (tipo == 3 ? 2 : 4) > 4) f.Position = r.ReadUInt32();
                for (int k = 0; k < qt; k++) faixa[k] = tipo == 3 ? r.ReadUInt16() : r.ReadUInt32();
            }
        }
        if (comp != 1 || amostras != 4 || faixa == null || porFaixa <= 0 || Larg <= 0 || Alt <= 0 || (long)faixa.Length * porFaixa < Alt)
            throw new Exception("Imagem convertida em formato inesperado.");
    }

    public void Linha(int y, byte[] b)
    {
        long p = faixa[y / porFaixa] + (long)(y % porFaixa) * Larg * 4;
        if (f.Position != p) f.Position = p;
        int n = 0, k;
        while (n < Larg * 4) { k = f.Read(b, n, Larg * 4 - n); if (k <= 0) throw new Exception("Imagem convertida incompleta."); n += k; }
    }

    // So um pedaco da linha: usado para girar sem carregar a imagem inteira.
    public void Pedaco(int y, int x, int n, byte[] b, int em)
    {
        f.Position = faixa[y / porFaixa] + (long)(y % porFaixa) * Larg * 4 + (long)x * 4;
        int t = 0, k;
        while (t < n * 4) { k = f.Read(b, em + t, n * 4 - t); if (k <= 0) throw new Exception("Imagem convertida incompleta."); t += k; }
    }

    public void Dispose() { r.Close(); }
}

// Entrega as linhas da peca como ela vai ficar na mesa: cortada, espelhada e girada.
class Peca
{
    const int FAIXA = 512;
    public readonly int Larg, Alt;
    readonly TiffCmyk im; readonly Ajustes a; readonly int x0, y0, pw, ph; readonly byte[] lin; byte[] bloco; int de = -1;

    public Peca(TiffCmyk im, Ajustes a, double resX, double resY)
    {
        this.im = im; this.a = a;
        x0 = Px(a.CorteEsq, resX); y0 = Px(a.CorteCima, resY);
        pw = im.Larg - x0 - Px(a.CorteDir, resX); ph = im.Alt - y0 - Px(a.CorteBaixo, resY);
        if (pw <= 0 || ph <= 0) throw new NaoCabe("O corte tirou a arte inteira. Diminua os valores do corte.");
        Larg = a.Deitado ? ph : pw; Alt = a.Deitado ? pw : ph;
        lin = new byte[im.Larg * 4];
    }

    public static int Px(double mm, double dpi) { return (int)Math.Round(mm / 25.4 * dpi); }

    public void Linha(int y, byte[] o)
    {
        if (!a.Deitado)
        {
            im.Linha(y0 + (a.Giro == 180 ? ph - 1 - y : y), lin);
            if ((a.Giro == 180) == a.Espelho) { Buffer.BlockCopy(lin, x0 * 4, o, 0, pw * 4); return; }
            for (int x = 0, s = (x0 + pw - 1) * 4; x < pw * 4; x += 4, s -= 4) { o[x] = lin[s]; o[x + 1] = lin[s + 1]; o[x + 2] = lin[s + 2]; o[x + 3] = lin[s + 3]; }
            return;
        }
        // deitada: cada linha da mesa e uma coluna da imagem
        int c = (a.Giro == 90) == a.Espelho ? pw - 1 - y : y, b = c / FAIXA * FAIXA, n = Math.Min(FAIXA, pw - b);
        if (b != de)
        {
            if (bloco == null) bloco = new byte[ph * FAIXA * 4];
            for (int k = 0; k < ph; k++) im.Pedaco(y0 + k, x0 + b, n, bloco, k * FAIXA * 4);
            de = b;
        }
        for (int x = 0; x < ph; x++)
        {
            int s = ((a.Giro == 90 ? ph - 1 - x : x) * FAIXA + c - b) * 4, d = x * 4;
            o[d] = bloco[s]; o[d + 1] = bloco[s + 1]; o[d + 2] = bloco[s + 2]; o[d + 3] = bloco[s + 3];
        }
    }
}

static class Motor
{
    static readonly byte[] COD = { 0x02, 0x01, 0x04, 0x00, 0xff };  // C M Y K primer
    static readonly int[] DY = { 0, 97, 41, 151, 211 }, DX = { 0, 53, 179, 113, 29 };
    public static string Pasta = AppDomain.CurrentDomain.BaseDirectory;

    static void Ghostscript(string temp, string args, Desistir desistir)
    {
        string gs = Environment.GetEnvironmentVariable("MIMAKI_GS") ?? Path.Combine(Path.Combine(Pasta, "gs"), "gswin64c.exe");
        if (!File.Exists(gs)) throw new Exception("Faltou a pasta gs do programa. Extraia o zip inteiro.");
        ProcessStartInfo i = new ProcessStartInfo(gs, "-q -dNOPAUSE -dBATCH -dSAFER --permit-file-read=rgb.icc --permit-file-read=cmyk.icc"
            + " --permit-file-read=maquina.icc -dEPSCrop -dLastPage=1 -dRenderIntent=1 -sDefaultRGBProfile=rgb.icc -sDefaultCMYKProfile=cmyk.icc " + args);
        i.WorkingDirectory = temp; i.UseShellExecute = false; i.CreateNoWindow = true;
        i.RedirectStandardOutput = true; i.RedirectStandardError = true;
        StringBuilder s = new StringBuilder();
        using (Process p = new Process())
        {
            p.StartInfo = i;
            DataReceivedEventHandler h = delegate(object o, DataReceivedEventArgs e) { if (e.Data != null) lock (s) if (s.Length < 2000) s.AppendLine(e.Data); };
            p.OutputDataReceived += h; p.ErrorDataReceived += h;
            p.Start(); p.BeginOutputReadLine(); p.BeginErrorReadLine();
            while (!p.WaitForExit(200))
                if (desistir()) { try { p.Kill(); } catch (InvalidOperationException) { } p.WaitForExit(); throw new Cancelado(); }
            p.WaitForExit();
            if (p.ExitCode != 0) {
                Servico.Log("ghostscript: " + s);
                throw new Exception("N\u00e3o consegui abrir esta arte. Exporte de novo do Corel em EPS ou PDF e tente outra vez.");
            }
        }
    }

    // Copia a arte e os perfis para a pasta temporaria: nomes simples evitam problema com acentos e espacos.
    public static string Preparar(string arte, string temp)
    {
        foreach (string n in new string[] { "rgb.icc", "cmyk.icc", "maquina.icc" })
            File.Copy(Path.Combine(Path.Combine(Pasta, "dados"), n), Path.Combine(temp, n), true);
        string a = "arte" + Path.GetExtension(arte).ToLowerInvariant();
        File.Copy(arte, Path.Combine(temp, a), true);
        File.SetAttributes(Path.Combine(temp, a), FileAttributes.Normal);
        return a;
    }

    // Tamanho da arte pela previa: precisao de um quarto de mm.
    public static void Previa(string temp, string a, out double larg, out double alt)
    {
        Ghostscript(temp, "-sDEVICE=png16m -r100 -dTextAlphaBits=4 -dGraphicsAlphaBits=4 -sOutputFile=previa.png " + a, delegate { return false; });
        string f = Path.Combine(temp, "previa.png");
        if (!File.Exists(f)) throw new Exception("Esta arte parece estar vazia.");
        byte[] c = new byte[24];
        using (FileStream p = File.OpenRead(f)) if (p.Read(c, 0, 24) < 24) throw new Exception("Esta arte parece estar vazia.");
        larg = (c[16] << 24 | c[17] << 16 | c[18] << 8 | c[19]) / 100.0 * 25.4; alt = (c[20] << 24 | c[21] << 16 | c[22] << 8 | c[23]) / 100.0 * 25.4;
    }

    static int Comprimir(byte[] b, int n, byte[] o)
    {
        int i = 0, lit = 0, q = 0;
        while (true)
        {
            int j = i;
            if (i < n) while (j < n && b[j] == b[i] && j - i < 128) j++;
            if (i >= n || j - i >= 2)
            {
                for (int k = lit; k < i; k += 128)
                {
                    int t = Math.Min(128, i - k);
                    o[q++] = (byte)(t - 1); Buffer.BlockCopy(b, k, o, q, t); q += t;
                }
                if (i >= n) return q;
                o[q++] = (byte)(257 - (j - i)); o[q++] = b[i]; lit = j;
            }
            i = j;
        }
    }

    static string Mm(double v) { return v.ToString("0.#", CultureInfo.GetCultureInfo("pt-BR")); }

    static void Conferir(double l, double a, double folga)
    {
        if (l > 300.05 + folga || a > 420.05 + folga)
            throw new NaoCabe("Isto ocupa " + Mm(l) + " x " + Mm(a) + " mm e n\u00e3o cabe na mesa (300 de largura x 420 de altura). Mude o tamanho, a posi\u00e7\u00e3o ou as c\u00f3pias.");
    }

    // larg e alt: tamanho aproximado da arte (0 = nao sei), para recusar o que nao cabe antes de converter.
    public static Trabalho Converter(string temp, string a, string saida, Ajustes aj, double larg, double alt, Aviso aviso, Desistir desistir)
    {
        if (larg > 0)
        {
            double pl = (larg - aj.CorteEsq - aj.CorteDir) * aj.EscalaX, pa = (alt - aj.CorteCima - aj.CorteBaixo) * aj.EscalaY;
            if (aj.Deitado) { double t0 = pl; pl = pa; pa = t0; }
            Conferir(aj.X + aj.Colunas * pl + (aj.Colunas - 1) * aj.EntreX, aj.Y + aj.Linhas * pa + (aj.Linhas - 1) * aj.EntreY, 0.6 * Math.Max(1, Math.Max(aj.EscalaX, aj.EscalaY)) * Math.Max(aj.Colunas, aj.Linhas));
            if (larg * aj.EscalaX * alt * aj.EscalaY > 4 * 300 * 420) throw new NaoCabe("Esta escala deixa a arte grande demais para converter. Corte a arte no Corel.");
        }
        // Os pontos da maquina nao sao quadrados (720 x 1200): deitada, a arte e convertida com as resolucoes trocadas.
        double resX = (aj.Deitado ? 1200 : 720) * aj.EscalaX, resY = (aj.Deitado ? 720 : 1200) * aj.EscalaY;
        string tif = Path.Combine(temp, "arte.tif"), marca = Path.Combine(temp, "arte.txt"), res = Servico.N(resX) + "x" + Servico.N(resY);
        if (!File.Exists(tif) || !File.Exists(marca) || File.ReadAllText(marca) != res)
        {
            File.Delete(marca); File.Delete(tif);
            Ghostscript(temp, "-sDEVICE=tiff32nc -r" + res + " -sOutputICCProfile=maquina.icc -sOutputFile=arte.tif " + a, desistir);
            if (!File.Exists(tif)) throw new Exception("Esta arte parece estar vazia.");
            File.WriteAllText(marca, res);
        }
        ushort[] masc = new ushort[65536]; int[] lim = new int[5 * 3 * 256]; byte[] cab; int posQt;
        using (BinaryReader r = new BinaryReader(File.OpenRead(Path.Combine(Path.Combine(Pasta, "dados"), "dados.bin"))))
        {
            for (int i = 0; i < masc.Length; i++) masc[i] = r.ReadUInt16();
            for (int i = 0; i < lim.Length; i++) lim[i] = r.ReadInt32();
            posQt = r.ReadInt32(); cab = r.ReadBytes(r.ReadInt32());
        }
        Trabalho t = new Trabalho();
        using (TiffCmyk im = new TiffCmyk(tif))
        {
            Peca peca = new Peca(im, aj, resX, resY);
            int w = peca.Larg, h = peca.Alt, vaoX = Peca.Px(aj.EntreX, 720), vaoY = Peca.Px(aj.EntreY, 1200), margem = Peca.Px(aj.Y, 1200);
            long tw = Peca.Px(aj.X, 720) + (long)aj.Colunas * w + (aj.Colunas - 1L) * vaoX, th = margem + (long)aj.Linhas * h + (aj.Linhas - 1L) * vaoY;
            t.LargMm = w / 720.0 * 25.4; t.AltMm = h / 1200.0 * 25.4; t.Arquivo = saida;
            t.ArteL = im.Larg / resX * 25.4; t.ArteA = im.Alt / resY * 25.4;
            t.FolhaL = tw / 720.0 * 25.4; t.FolhaA = th / 1200.0 * 25.4;
            Conferir(t.FolhaL, t.FolhaA, 0);
            int[] pos = new int[aj.Colunas];
            for (int i = 0; i < pos.Length; i++) pos[i] = Peca.Px(aj.X, 720) + i * (w + vaoX) + w - 1;
            using (FileStream f = new FileStream(saida, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20))
            {
                BitConverter.GetBytes((int)th).CopyTo(cab, posQt);
                f.Write(cab, 0, cab.Length);
                byte[] qx = { 0x51, 0x58, 5, 1, 0, 0, 0, 0 }, pula = { 0x51, 0x52, 1, 1 }, fim = { 0x51, 0x45, 0 };
                byte[] qd = { 0x51, 0x52, 1, 0, 0x51, 0x59, 5, 0, 0, 0, 0, 0, 0x51, 0x44, 9, 0, 1, 2, 0, 0, 1, 0, 0, 0 };
                f.Write(qx, 0, 8);
                int nb = ((int)tw + 7) / 8 * 2;
                byte[] px = new byte[w * 4], l = new byte[nb], z = new byte[nb * 2 + 16];
                for (int j = 0; j < aj.Linhas; j++)
                {
                    for (int y = 0; y < h; y++)      // topo da arte primeiro, cada linha invertida
                    {
                        peca.Linha(y, px);
                        for (int k = 0; k < 5; k++)
                        {
                            Array.Clear(l, 0, nb);
                            int my = ((y + DY[k]) & 255) << 8, dx = DX[k], b1 = k * 768 + 256, b2 = b1 + 256, b0 = k * 768, n = 0;
                            for (int x = 0; x < w; x++)
                            {
                                int c = x * 4, v;
                                if (k < 4) v = px[c + k]; else v = (px[c] | px[c + 1] | px[c + 2] | px[c + 3]) == 0 ? 0 : 255;
                                if (v == 0) continue;
                                int m = masc[my | ((x + dx) & 255)];
                                int g = m < lim[b0 + v] ? 3 : m < lim[b1 + v] ? 2 : m < lim[b2 + v] ? 1 : 0;
                                if (g == 0) continue;
                                for (int i = 0; i < pos.Length; i++) { int u = pos[i] - x; l[u >> 2] |= (byte)(g << (6 - 2 * (u & 3))); }
                                n++;
                            }
                            if (n == 0) continue;
                            t.Pontos[k] += (long)n * pos.Length;
                            int q = Comprimir(l, nb, z);
                            qd[15] = COD[k]; qd[18] = (byte)nb; qd[19] = (byte)(nb >> 8); qd[22] = (byte)q; qd[23] = (byte)(q >> 8);
                            f.Write(qd, 0, qd.Length); f.Write(z, 0, q);
                        }
                        f.Write(pula, 0, 4);
                        if ((y & 63) == 0) { if (desistir()) throw new Cancelado(); aviso((long)j * h + y, (long)aj.Linhas * h); }
                    }
                    for (int y = j < aj.Linhas - 1 ? vaoY : margem; y > 0; y--) f.Write(pula, 0, 4);
                }
                f.Write(qx, 0, 8); f.Write(fim, 0, 3);
            }
        }
        long tudo = 0; foreach (long p in t.Pontos) tudo += p;
        if (tudo == 0) throw new Exception("Esta arte est\u00e1 toda em branco: n\u00e3o h\u00e1 nada para imprimir.");
        return t;
    }
}

#if !TESTE
class Usb : IPorta, IDisposable
{
    public static readonly Guid DADOS = new Guid("fe95693e-6c2f-4e29-9c72-dfd6fe223641");
    public static readonly Guid STATUS = new Guid("ff03359a-e795-4178-aa41-7fa15805427c");
    static readonly IntPtr INVALIDO = new IntPtr(-1);

    [StructLayout(LayoutKind.Sequential)]
    struct IfaceData { public int cbSize; public Guid guid; public int flags; public IntPtr reservado; }

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr SetupDiGetClassDevs(ref Guid g, IntPtr e, IntPtr h, int f);
    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiEnumDeviceInterfaces(IntPtr s, IntPtr d, ref Guid g, int i, ref IfaceData r);
    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr s, ref IfaceData r, IntPtr buf, int n, out int precisa, IntPtr d);
    [DllImport("setupapi.dll")]
    static extern bool SetupDiDestroyDeviceInfoList(IntPtr s);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateFile(string n, uint acesso, uint share, IntPtr sa, uint modo, uint attr, IntPtr t);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DeviceIoControl(IntPtr h, uint c, byte[] i, int ni, byte[] o, int no, out int n, IntPtr ov);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool WriteFile(IntPtr h, IntPtr buf, int n, IntPtr escritos, IntPtr ov);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetOverlappedResult(IntPtr h, IntPtr ov, out int n, bool espera);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr CreateEvent(IntPtr sa, bool manual, bool inicial, string nome);
    [DllImport("kernel32.dll")]
    static extern bool ResetEvent(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern uint WaitForSingleObject(IntPtr h, uint ms);
    [DllImport("kernel32.dll")]
    static extern bool CancelIo(IntPtr h);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr h);

    // Devolve o caminho se existir exatamente uma maquina.
    public static string Achar(Guid g)
    {
        string achado = null;
        IntPtr s = SetupDiGetClassDevs(ref g, IntPtr.Zero, IntPtr.Zero, 0x12);
        if (s == INVALIDO) return null;
        try
        {
            IfaceData r = new IfaceData();
            r.cbSize = Marshal.SizeOf(typeof(IfaceData));
            for (int i = 0; SetupDiEnumDeviceInterfaces(s, IntPtr.Zero, ref g, i, ref r); i++)
            {
                if (achado != null) throw new Exception("H\u00e1 mais de uma Mimaki ligada neste computador.");
                int precisa;
                SetupDiGetDeviceInterfaceDetail(s, ref r, IntPtr.Zero, 0, out precisa, IntPtr.Zero);
                if (precisa <= 0) return null;
                IntPtr buf = Marshal.AllocHGlobal(precisa);
                try
                {
                    Marshal.WriteInt32(buf, IntPtr.Size == 8 ? 8 : 6);
                    if (!SetupDiGetDeviceInterfaceDetail(s, ref r, buf, precisa, out precisa, IntPtr.Zero)) return null;
                    achado = Marshal.PtrToStringUni(new IntPtr(buf.ToInt64() + 4));
                }
                finally { Marshal.FreeHGlobal(buf); }
            }
        }
        finally { SetupDiDestroyDeviceInfoList(s); }
        return achado;
    }

    // So leitura: nome e bloco de status.
    public static bool Ler(string caminho, out string nome, out byte[] status)
    {
        nome = ""; status = null;
        IntPtr h = CreateFile(caminho, 0x80000000, 1, IntPtr.Zero, 3, 0x80, IntPtr.Zero);
        if (h == INVALIDO) return false;
        try
        {
            int n;
            byte[] b = new byte[0x400];
            if (!DeviceIoControl(h, 0x222000, null, 0, b, b.Length, out n, IntPtr.Zero)) return false;
            nome = Encoding.ASCII.GetString(b, 0, Math.Max(0, Math.Min(n, b.Length))).Split('\0')[0];
            byte[] ped = new byte[] { 0, 0, 0, 0, 1, 0, 0, 0 };
            byte[] st = new byte[0x808];
            if (!DeviceIoControl(h, 0x2220C0, ped, ped.Length, st, st.Length, out n, IntPtr.Zero)) return false;
            int tam = BitConverter.ToInt32(st, 4);
            if (BitConverter.ToInt32(st, 0) != 1 || tam <= 0 || tam > st.Length - 8) return false;
            status = new byte[tam];
            Array.Copy(st, 8, status, 0, tam);
            return true;
        }
        finally { CloseHandle(h); }
    }

    IntPtr h, ev, ov;

    public Usb(string caminho)
    {
        h = CreateFile(caminho, 0x40000000, 0, IntPtr.Zero, 3, 0x40000000, IntPtr.Zero);
        if (h == INVALIDO)
            throw new Exception("N\u00e3o abriu a comunica\u00e7\u00e3o com a m\u00e1quina. Erro " + Marshal.GetLastWin32Error() + ". O RasterLink est\u00e1 fechado? Nada foi enviado.");
        ev = CreateEvent(IntPtr.Zero, true, false, null);
        if (ev == IntPtr.Zero) { CloseHandle(h); throw new Exception("CreateEvent falhou."); }
        ov = Marshal.AllocHGlobal(32);
    }

    public int Gravar(byte[] d, int pos, int n, out uint erro)
    {
        ResetEvent(ev);
        for (int i = 0; i < 32; i += 4) Marshal.WriteInt32(ov, i, 0);
        Marshal.WriteIntPtr(ov, 2 * IntPtr.Size + 8, ev); // OVERLAPPED.hEvent
        GCHandle g = GCHandle.Alloc(d, GCHandleType.Pinned);
        try
        {
            IntPtr p = new IntPtr(g.AddrOfPinnedObject().ToInt64() + pos);
            if (!WriteFile(h, p, n, IntPtr.Zero, ov))
            {
                erro = unchecked((uint)Marshal.GetLastWin32Error());
                if (erro != 997) return 0; // so 997 (em andamento) tem resultado para esperar
            }
            // O driver encerra sozinho cada gravacao em cerca de 3 s; 60 s sem resposta e falha.
            if (WaitForSingleObject(ev, 60000) != 0)
            {
                CancelIo(h);
                int x; GetOverlappedResult(h, ov, out x, true);
                erro = 1460;
                return x;
            }
            int feitos;
            erro = GetOverlappedResult(h, ov, out feitos, true) ? 0 : unchecked((uint)Marshal.GetLastWin32Error());
            return feitos;
        }
        finally { g.Free(); }
    }

    public void Dispose()
    {
        if (h != IntPtr.Zero) { CloseHandle(h); CloseHandle(ev); Marshal.FreeHGlobal(ov); h = IntPtr.Zero; }
    }
}

#endif

// Estado unico do conector: uma arte por vez, uma impressao por vez.
class Servico
{
    public const string VERSAO = "1.1.0", MODELO = "UJF-3042FX";
    static readonly string[] TINTAS = { "Magenta", "Ciano", "Amarelo", "Preto", "Branco", "Primer" };
    readonly object trava = new object();
    static readonly object travaUsb = new object();
    readonly string temp;

    string id = "", nome = "", fase = "vazio", erro = "";
    bool parcial;
    double progresso;
    Trabalho pronto;
    Ajustes ajustes = new Ajustes();
    volatile int revisao;           // sobe a cada ajuste: so imprime a revisao que a pessoa viu na tela
    double arteL, arteA;
    readonly object travaConv = new object();
    volatile bool enviando, fechando;
    volatile byte[] ultimo; volatile string erroMaq = "Procurando a Mimaki..."; volatile int estado = -1;
    long pedidoEm;      // ultima vez que o sistema perguntou: sem ninguem olhando, a maquina nao e consultada

    public Servico()
    {
        temp = Path.Combine(Path.GetTempPath(), "ConectorMimaki_" + Process.GetCurrentProcess().Id);
        Directory.CreateDirectory(temp);
        Thread v = new Thread(Vigiar); v.IsBackground = true; v.Start();
    }

    public bool Enviando { get { return enviando; } }

    public void Fechar()
    {
        fechando = true;
        try { Directory.Delete(temp, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    public static void Log(string s)
    {
        try
        {
            string f = Path.Combine(Motor.Pasta, "registro.txt");
            if (File.Exists(f) && new FileInfo(f).Length > 2000000) File.Delete(f);
            File.AppendAllText(f, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss ") + s + "\r\n");
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    static bool Ler(string c, out string n, out byte[] st) { lock (travaUsb) return Usb.Ler(c, out n, out st); }

    // So leitura, e so enquanto a aba Mimaki esta aberta. Pausa durante o envio.
    void Vigiar()
    {
        string antes = null;
        while (!fechando)
        {
            if (enviando || unchecked((uint)(Environment.TickCount - (int)Interlocked.Read(ref pedidoEm))) > 10000) { Thread.Sleep(300); continue; }
            string e = "", n; byte[] st = null; bool achou = false;
            try
            {
                string c = Usb.Achar(Usb.STATUS);
                if (c == null) e = "Mimaki n\u00e3o encontrada";
                else if (!Ler(c, out n, out st) || st.Length < 0x320) e = "N\u00e3o consegui ler a m\u00e1quina";
                else if (!n.StartsWith(MODELO)) e = "M\u00e1quina diferente: " + n;
                else achou = true;
            }
            catch (Exception x) { e = x.Message; }
            if (!enviando) { erroMaq = e; ultimo = achou ? st : null; estado = achou ? st[0x2d] : -1; }
            string agora = achou ? "maquina: codigo " + st[0x2d].ToString("x2") : "maquina: " + e;
            if (agora != antes) { Log(agora); antes = agora; }
            Thread.Sleep(1500);
        }
    }

    static string J(string s)
    {
        StringBuilder b = new StringBuilder("\"");
        foreach (char c in s ?? "")
        {
            if (c == '"' || c == '\\') b.Append('\\').Append(c);
            else if (c < ' ') b.Append("\\u").Append(((int)c).ToString("x4"));
            else b.Append(c);
        }
        return b.Append('"').ToString();
    }

    public static string N(double d) { return d.ToString("0.####", CultureInfo.InvariantCulture); }

    public string Estado()
    {
        Interlocked.Exchange(ref pedidoEm, Environment.TickCount);
        StringBuilder b = new StringBuilder("{\"versao\":" + J(VERSAO));
        byte[] s = ultimo; int e = estado;
        string sit = enviando ? "recebendo" : s == null ? "ausente" : e == 0x20 ? "pronta" : e == 0x21 ? "imprimindo" : "pausa";
        b.Append(",\"maquina\":{\"situacao\":" + J(sit) + ",\"erro\":" + J(s == null ? erroMaq : "") + ",\"tintas\":[");
        for (int i = 0; s != null && i < 6; i++)
        {
            int v = s[0xa8 + 2 * i] << 8 | s[0xa9 + 2 * i];
            b.Append(i > 0 ? "," : "").Append("{\"nome\":" + J(TINTAS[i]) + ",\"nivel\":" + (v > 100 ? "null" : v.ToString()) + "}");
        }
        b.Append("]}");
        lock (trava)
        {
            b.Append(",\"trabalho\":{\"id\":" + J(id) + ",\"nome\":" + J(nome) + ",\"fase\":" + J(fase) + ",\"erro\":" + J(erro)
                + ",\"parcial\":" + (parcial ? "true" : "false") + ",\"progresso\":" + N(progresso));
            b.Append(",\"revisao\":" + revisao + ",\"ajustes\":" + ajustes.Json());
            if (arteL > 0) b.Append(",\"arteL\":" + N(arteL) + ",\"arteA\":" + N(arteA));
            if (pronto != null) b.Append(",\"largura\":" + N(pronto.LargMm) + ",\"altura\":" + N(pronto.AltMm) + ",\"folhaL\":" + N(pronto.FolhaL) + ",\"folhaA\":" + N(pronto.FolhaA));
            b.Append("}}");
        }
        return b.ToString();
    }

    bool Ocupado { get { return fase == "abrindo" || fase == "convertendo" || fase == "enviando" || fase == "imprimindo"; } }

    void Fase(string f) { lock (trava) { fase = f; progresso = 0; } Log("fase " + f); }
    void Progresso(long a, long b) { lock (trava) progresso = b <= 0 ? 0 : Math.Max(0, Math.Min(1, (double)a / b)); }

    // Reserva a vez antes de receber o arquivo, para duas janelas nao misturarem as artes.
    public string Reservar(string n)
    {
        string x = Path.GetExtension(n).ToLowerInvariant();
        if (x != ".eps" && x != ".pdf") throw new Recusa(415, "Use um arquivo EPS ou PDF.");
        lock (trava)
        {
            if (Ocupado) throw new Recusa(409, "Espere terminar o que est\u00e1 em andamento.");
            if (parcial) throw new Recusa(409, "Antes, limpe no painel o que a m\u00e1quina recebeu pela metade.");
            id = Guid.NewGuid().ToString("N"); nome = n; fase = "abrindo"; erro = ""; progresso = 0; pronto = null;
            ajustes = new Ajustes(); revisao++; arteL = arteA = 0;
            return id;
        }
    }

    public string PastaDe(string trab) { string p = Path.Combine(temp, trab); Directory.CreateDirectory(p); return p; }

    public void Falhou(string msg, bool metade)
    {
        lock (trava) { fase = "erro"; erro = msg; parcial = metade; progresso = 0; }
        Log("ERRO " + msg);
    }

    public void Preparar(string trab, string arq)
    {
        Thread t = new Thread(delegate()
        {
            string pasta = PastaDe(trab);
            try
            {
                foreach (string d in Directory.GetDirectories(temp)) if (d != pasta) try { Directory.Delete(d, true); } catch (IOException) { }
                string a = Motor.Preparar(arq, pasta);
                File.Delete(arq);
                double l, h; Motor.Previa(pasta, a, out l, out h);
                int rev;
                lock (trava) { arteL = l; arteA = h; fase = "convertendo"; progresso = 0; rev = revisao; }
                Converter(trab, rev);
            }
            catch (Exception e) { Log(e.ToString()); Falhou(e.Message, false); }
        });
        t.IsBackground = true; t.Start();
    }

    // Uma conversao por vez. Se a pessoa mexer de novo nos ajustes, a antiga para e a nova comeca.
    void Converter(string trab, int rev)
    {
        string pasta = PastaDe(trab); Desistir velha = delegate { return revisao != rev; };
        lock (travaConv)
        {
            Ajustes aj; double l, h; string a = null;
            lock (trava) { if (velha()) return; aj = ajustes; l = arteL; h = arteA; }
            foreach (string x in new string[] { "arte.eps", "arte.pdf" }) if (File.Exists(Path.Combine(pasta, x))) a = x;
            try
            {
                Trabalho j = Motor.Converter(pasta, a, Path.Combine(pasta, "pronto.prn"), aj, l, h, delegate(long f, long t) { if (!velha()) Progresso(f, t); }, velha);
                lock (trava) { if (velha()) return; pronto = j; arteL = j.ArteL; arteA = j.ArteA; fase = "pronto"; progresso = 0; }
                Log("arte pronta " + nome + " | peca " + N(j.LargMm) + " x " + N(j.AltMm) + " mm | " + aj.Json());
            }
            catch (Cancelado) { }
            catch (NaoCabe e) { lock (trava) { if (velha()) return; fase = "ajustar"; erro = e.Message; progresso = 0; } }
            catch (Exception e) { if (velha()) return; Log(e.ToString()); Falhou(e.Message, false); }
        }
    }

    public void Ajustar(string trab, Ajustes novo)
    {
        int rev;
        lock (trava)
        {
            if (trab != id || id == "" || arteL <= 0) throw new Recusa(404, "Arte n\u00e3o encontrada.");
            if (fase == "abrindo" || fase == "enviando" || fase == "imprimindo" || parcial) throw new Recusa(409, "Espere terminar o que est\u00e1 em andamento.");
            ajustes = novo; rev = ++revisao; pronto = null; erro = ""; fase = "convertendo"; progresso = 0;
        }
        Thread t = new Thread(delegate() { Converter(trab, rev); });
        t.IsBackground = true; t.Start();
    }

    public string Previa(string trab)
    {
        lock (trava) if (trab != id || id == "") throw new Recusa(404, "Arte n\u00e3o encontrada.");
        string f = Path.Combine(PastaDe(trab), "previa.png");
        if (!File.Exists(f)) throw new Recusa(404, "Pr\u00e9via ainda n\u00e3o est\u00e1 pronta.");
        return f;
    }

    public void Imprimir(string trab, string rev)
    {
        Trabalho j;
        lock (trava)
        {
            if (trab != id || pronto == null || (fase != "pronto" && fase != "terminou")) throw new Recusa(409, "Esta arte n\u00e3o est\u00e1 pronta para imprimir.");
            // Pagina antiga nao manda a revisao: so vale para arte sem ajustes.
            if (rev != revisao.ToString() && !(rev == "" && ajustes.Json() == new Ajustes().Json())) throw new Recusa(409, "Os ajustes mudaram. Confira de novo antes de imprimir.");
            j = pronto; fase = "enviando"; progresso = 0; erro = ""; Envio.Parar = false;
        }
        Thread t = new Thread(delegate()
        {
            try { Mandar(j); }
            catch (Exception e)
            {
                bool metade = enviando; enviando = false;
                Falhou(e is Parado ? "Envio parado." : e.Message, metade);
            }
        });
        t.IsBackground = true; t.Start();
    }

    public void Parar()
    {
        lock (trava) if (fase != "enviando") throw new Recusa(409, "O envio j\u00e1 terminou. Para parar a impress\u00e3o, use o painel da m\u00e1quina.");
        Envio.Parar = true;
    }

    // Depois de um erro: a pessoa confirma que resolveu no painel e a arte volta a ficar pronta.
    public void Continuar()
    {
        lock (trava)
        {
            if (fase != "erro") return;
            parcial = false; erro = "";
            if (pronto != null) fase = "pronto"; else { fase = "vazio"; id = nome = ""; }
        }
    }

    static long Contador(byte[] s, int i) { int o = 0x308 + 4 * i; return (long)((uint)s[o] << 24 | (uint)s[o + 1] << 16 | (uint)s[o + 2] << 8 | s[o + 3]); }

    void Mandar(Trabalho j)
    {
        // Confere o estado de novo, direto na maquina, logo antes de enviar.
        string cs = Usb.Achar(Usb.STATUS), cd = Usb.Achar(Usb.DADOS), n; byte[] a;
        if (cs == null || cd == null || !Ler(cs, out n, out a) || a.Length < 0x320 || !n.StartsWith(MODELO)) throw new Exception("N\u00e3o achei a Mimaki. Nada foi enviado.");
        if (a[0x2d] != 0x20) throw new Exception("A m\u00e1quina n\u00e3o est\u00e1 pronta. Aperte REMOTE no painel. Nada foi enviado.");
        Log("enviando " + nome);
        using (FileStream f = File.OpenRead(j.Arquivo))
        using (Usb u = new Usb(cd))
        {
            enviando = true;
            Envio.Tudo(u, f, f.Length, Progresso);
        }
        enviando = false; Fase("imprimindo");
        bool comecou = false; long maior = 1; int semVer = 0; byte[] s = a; Stopwatch q = Stopwatch.StartNew();
        while (true)
        {
            Thread.Sleep(1000);
            byte[] st;
            if (!Ler(cs, out n, out st) || st.Length != a.Length)
            {
                if (++semVer > 30) throw new Exception("Perdi a comunica\u00e7\u00e3o com a m\u00e1quina. Ela j\u00e1 recebeu a arte inteira: veja o painel antes de imprimir de novo.");
                continue;
            }
            semVer = 0; s = st; ultimo = st; estado = st[0x2d];
            if (s[0x2d] == 0x21)
            {
                comecou = true;
                long falta = (long)((uint)s[0x34] << 24 | (uint)s[0x35] << 16 | (uint)s[0x36] << 8 | s[0x37]);
                if (falta > maior) maior = falta;
                if (falta > 0) Progresso(maior - falta, maior);
            }
            else if (s[0x2d] == 0x20 && comecou) break;
            else if (!comecou && q.ElapsedMilliseconds > 180000) throw new Exception("A m\u00e1quina recebeu tudo, mas n\u00e3o vi a impress\u00e3o come\u00e7ar. Veja o painel antes de imprimir de novo.");
        }
        long limpeza = Contador(s, 4) - Contador(a, 4);
        int[] ordem = { 1, 0, 2, 3, 5 }; StringBuilder b = new StringBuilder("conferencia (mil pontos, arquivo/maquina):");
        for (int i = 0; i < 5; i++) b.Append(' ').Append(TINTAS[ordem[i]]).Append(' ').Append(j.Pontos[i] / 1000).Append('/').Append(Contador(s, ordem[i]) - Contador(a, ordem[i]) - limpeza);
        Log(b.ToString());
        Fase("terminou");
    }
}

class Recusa : Exception
{
    public int Codigo;
    public Recusa(int c, string m) : base(m) { Codigo = c; }
}

// Servidor HTTP minimo, preso ao proprio computador (127.0.0.1). So atende paginas do sistema Classul.
class Servidor
{
    public const int PORTA = 47042;
    const long MAXIMO = 500L * 1024 * 1024;
    readonly Servico s;
    readonly TcpListener l;
    readonly List<string> origens = new List<string>();

    public Servidor(Servico s, int porta)
    {
        this.s = s;
        origens.Add("https://sistema-classul.vercel.app");
        string f = Path.Combine(Motor.Pasta, "origens.txt");    // outros enderecos do sistema, um por linha
        if (File.Exists(f)) foreach (string x in File.ReadAllLines(f)) if (x.Trim() != "") origens.Add(x.Trim().TrimEnd('/'));
        l = new TcpListener(IPAddress.Loopback, porta);
        l.Start();
        Thread t = new Thread(Aceitar); t.IsBackground = true; t.Start();
    }

    void Aceitar()
    {
        while (true)
        {
            TcpClient c;
            try { c = l.AcceptTcpClient(); } catch (SocketException) { Thread.Sleep(200); continue; } catch (ObjectDisposedException) { return; }
            ThreadPool.QueueUserWorkItem(delegate
            {
                try { c.ReceiveTimeout = c.SendTimeout = 30000; using (NetworkStream n = c.GetStream()) Atender(n); }
                catch (IOException) { }
                catch (Exception e) { Servico.Log("pedido: " + e); }
                finally { c.Close(); }
            });
        }
    }

    void Atender(Stream n)
    {
        byte[] b = new byte[16384]; int tem = 0, fim = -1;
        while (fim < 0)
        {
            if (tem == b.Length) return;
            int k = n.Read(b, tem, b.Length - tem); if (k <= 0) return; tem += k;
            for (int i = 3; i < tem; i++) if (b[i] == 10 && b[i - 1] == 13 && b[i - 2] == 10 && b[i - 3] == 13) { fim = i + 1; break; }
        }
        string[] linhas = Encoding.ASCII.GetString(b, 0, fim).Split(new string[] { "\r\n" }, StringSplitOptions.None);
        string[] pl = linhas[0].Split(' ');
        if (pl.Length < 3) return;
        Dictionary<string, string> cab = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        for (int i = 1; i < linhas.Length; i++) { int p = linhas[i].IndexOf(':'); if (p > 0) cab[linhas[i].Substring(0, p).Trim()] = linhas[i].Substring(p + 1).Trim(); }
        string metodo = pl[0], origem, host, tam;
        cab.TryGetValue("Origin", out origem); cab.TryGetValue("Host", out host); cab.TryGetValue("Content-Length", out tam);
        long corpo; if (!long.TryParse(tam ?? "0", NumberStyles.None, CultureInfo.InvariantCulture, out corpo)) corpo = 0;

        // Outro site aberto no navegador nao pode mandar na maquina.
        if (origem == null || !origens.Contains(origem) || host == null || !(host.StartsWith("127.0.0.1:") || host.StartsWith("localhost:")))
        {
            Responder(n, 403, null, "application/json", Encoding.UTF8.GetBytes("{\"erro\":\"Origem n\u00e3o permitida.\"}"));
            return;
        }
        if (metodo == "OPTIONS") { Responder(n, 204, origem, null, new byte[0]); return; }

        string caminho = pl[1], consulta = ""; int q = caminho.IndexOf('?');
        if (q >= 0) { consulta = caminho.Substring(q + 1); caminho = caminho.Substring(0, q); }
        try
        {
            string r = metodo + " " + caminho;
            if (r == "GET /estado") { Json(n, origem, s.Estado()); return; }
            if (r == "GET /previa") { Responder(n, 200, origem, "image/png", File.ReadAllBytes(s.Previa(Parametro(consulta, "id")))); return; }
            if (r == "POST /arte")
            {
                if (corpo <= 0 || corpo > MAXIMO) throw new Recusa(413, "Arquivo vazio ou grande demais (m\u00e1ximo 500 MB).");
                string nome = Parametro(consulta, "nome"), id = s.Reservar(nome);
                try
                {
                    string arq = Path.Combine(s.PastaDe(id), "recebido" + Path.GetExtension(nome).ToLowerInvariant());
                    using (FileStream f = new FileStream(arq, FileMode.Create))
                    {
                        long falta = corpo; int k = (int)Math.Min(tem - fim, falta);
                        f.Write(b, fim, k); falta -= k;
                        byte[] g = new byte[65536];
                        while (falta > 0)
                        {
                            k = n.Read(g, 0, (int)Math.Min(g.Length, falta));
                            if (k <= 0) throw new IOException("O arquivo chegou pela metade.");
                            f.Write(g, 0, k); falta -= k;
                        }
                    }
                    s.Preparar(id, arq);
                }
                catch (Exception) { s.Falhou("N\u00e3o consegui receber o arquivo. Tente de novo.", false); throw; }
                Json(n, origem, "{\"id\":\"" + id + "\"}"); return;
            }
            if (r == "POST /imprimir") s.Imprimir(Parametro(consulta, "id"), Parametro(consulta, "revisao"));
            else if (r == "POST /ajustes") s.Ajustar(Parametro(consulta, "id"), Ajustes.Ler(consulta));
            else if (r == "POST /parar") s.Parar();
            else if (r == "POST /continuar") s.Continuar();
            else throw new Recusa(404, "Endere\u00e7o desconhecido.");
            Json(n, origem, "{\"ok\":true}");
        }
        catch (Recusa e)
        {
            Responder(n, e.Codigo, origem, "application/json", Encoding.UTF8.GetBytes("{\"erro\":\"" + e.Message + "\"}"));
            // le o resto do arquivo recusado, senao o navegador perde a resposta
            long falta = corpo - (tem - fim); byte[] g = new byte[65536]; int k;
            while (falta > 0 && (k = n.Read(g, 0, g.Length)) > 0) falta -= k;
        }
    }

    static string Parametro(string consulta, string chave)
    {
        foreach (string p in consulta.Split('&')) if (p.StartsWith(chave + "=")) return Uri.UnescapeDataString(p.Substring(chave.Length + 1));
        return "";
    }

    static void Json(Stream n, string origem, string j) { Responder(n, 200, origem, "application/json; charset=utf-8", Encoding.UTF8.GetBytes(j)); }

    static void Responder(Stream n, int codigo, string origem, string tipo, byte[] corpo)
    {
        StringBuilder h = new StringBuilder("HTTP/1.1 " + codigo + " " + (codigo < 300 ? "OK" : "Recusado") + "\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nVary: Origin\r\nContent-Length: " + corpo.Length + "\r\n");
        if (tipo != null) h.Append("Content-Type: " + tipo + "\r\n");
        if (origem != null) h.Append("Access-Control-Allow-Origin: " + origem + "\r\nAccess-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Headers: content-type\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Max-Age: 600\r\n");
        byte[] c = Encoding.ASCII.GetBytes(h.Append("\r\n").ToString());
        n.Write(c, 0, c.Length); n.Write(corpo, 0, corpo.Length); n.Flush();
    }
}

// Icone perto do relogio: mostra que o conector esta ligado.
class Bandeja : ApplicationContext
{
    readonly NotifyIcon icone = new NotifyIcon();
    readonly Servico s;

    public Bandeja(Servico s)
    {
        this.s = s;
        using (Bitmap b = new Bitmap(16, 16))
        {
            using (Graphics g = Graphics.FromImage(b))
            using (Font f = new Font("Arial", 10f, FontStyle.Bold, GraphicsUnit.Pixel))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.FillEllipse(Brushes.Black, 0, 0, 15, 15);
                g.DrawString("M", f, Brushes.White, 2f, 2f);
            }
            icone.Icon = Icon.FromHandle(b.GetHicon());
        }
        icone.Text = "Conector Mimaki " + Servico.VERSAO;
        ContextMenuStrip m = new ContextMenuStrip();
        m.Items.Add("Abrir a aba Mimaki", null, delegate { Abrir(); });
        m.Items.Add("Desligar o conector", null, delegate { Sair(); });
        icone.ContextMenuStrip = m; icone.DoubleClick += delegate { Abrir(); }; icone.Visible = true;
    }

    static void Abrir()
    {
        try { Process.Start("https://sistema-classul.vercel.app/#mimaki"); } catch (System.ComponentModel.Win32Exception) { }
    }

    void Sair()
    {
        if (s.Enviando) { MessageBox.Show("Uma arte est\u00e1 sendo enviada para a m\u00e1quina. Espere terminar.", "Conector Mimaki"); return; }
        icone.Visible = false; s.Fechar(); ExitThread();
    }

    [STAThread]
    static int Main(string[] a)
    {
        if ((a.Length == 3 || a.Length == 4) && a[0] == "--gerar")     // so converte, sem maquina (usado nos testes)
        {
            string t = Path.Combine(Path.GetTempPath(), "mimaki_gerar_" + Process.GetCurrentProcess().Id); Directory.CreateDirectory(t);
            try { Motor.Converter(t, Motor.Preparar(a[1], t), a[2], Ajustes.Ler(a.Length == 4 ? a[3] : ""), 0, 0, delegate { }, delegate { return false; }); return 0; }
            catch (Exception e) { Console.WriteLine("ERRO " + e.Message); return 1; }
            finally { Directory.Delete(t, true); }
        }
        bool so;
        using (new Mutex(true, "ConectorMimaki", out so))
        {
            if (!so) return 0;
            Servico s = new Servico();
            // Logo depois de uma reinstalacao a porta pode demorar a ser liberada: insiste por 1 minuto.
            for (int i = 0; ; i++) try { new Servidor(s, Servidor.PORTA); break; }
            catch (SocketException e)
            {
                if (i < 30) { Thread.Sleep(2000); continue; }
                MessageBox.Show("Outro programa est\u00e1 usando a porta do conector.\r\n" + e.Message, "Conector Mimaki"); return 1;
            }
            Servico.Log("conector " + Servico.VERSAO + " ligado");
            if (Environment.GetEnvironmentVariable("CONECTOR_SEM_TELA") != null) Thread.Sleep(Timeout.Infinite);
            Application.EnableVisualStyles();
            Application.Run(new Bandeja(s));
        }
        return 0;
    }
}
